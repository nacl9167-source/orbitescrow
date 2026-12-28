use orbit_escrow::{
    create_escrow, enter, roles_distinct, sha256, Change, Error, Event, Milestone, Role::*,
    State::*, Terms, MAX_MILESTONES, MAX_PROOF_BYTES,
};

const ARTIFACT: &[u8] = b"orbit/agent-v1/result";
fn m() -> Milestone {
    Milestone::locked(Terms {
        amount: 45,
        deadline: 1_000,
        commitment: sha256(ARTIFACT),
    })
}
fn proven() -> Milestone {
    m().submit_delivery_proof(Worker, 999, ARTIFACT)
        .unwrap()
        .next
}

#[test]
fn create_locks_checked_sum_with_exclusive_identities() {
    let first = m().terms;
    let second = Terms {
        amount: 75,
        deadline: 2_000,
        commitment: sha256(b"next"),
    };
    assert!(roles_distinct(&1, &2, &3));
    assert!(!roles_distinct(&1, &1, &3));
    assert!(!roles_distinct(&1, &2, &1));
    assert!(!roles_distinct(&1, &2, &2));
    assert_eq!(
        create_escrow(Employer, 1, &[first, second]),
        Ok(Event::Created(120))
    );
    assert_eq!(create_escrow(Worker, 1, &[first]), Err(Error::BadRole));
    assert_eq!(create_escrow(Employer, 1, &[]), Err(Error::BadCount));
    assert_eq!(
        create_escrow(Employer, 1, &[first; MAX_MILESTONES + 1]),
        Err(Error::BadCount)
    );
    assert_eq!(
        create_escrow(Employer, 1, &[second, first]),
        Err(Error::BadTerms)
    );
    assert_eq!(
        create_escrow(
            Employer,
            1,
            &[
                first,
                Terms {
                    commitment: first.commitment,
                    ..second
                }
            ]
        ),
        Err(Error::BadTerms)
    );
    assert_eq!(
        create_escrow(
            Employer,
            1,
            &[
                first,
                Terms {
                    amount: i128::MAX,
                    ..second
                }
            ]
        ),
        Err(Error::Overflow)
    );
}

#[test]
fn rejects_non_positive_past_and_missing_obligations() {
    let t = m().terms;
    for invalid in [
        Terms { amount: 0, ..t },
        Terms { amount: -1, ..t },
        Terms {
            commitment: [0; 32],
            ..t
        },
        Terms { deadline: 10, ..t },
        Terms { deadline: 9, ..t },
    ] {
        assert_eq!(
            create_escrow(Employer, 10, &[invalid]),
            Err(Error::BadTerms)
        );
    }
}

#[test]
fn real_sha256_must_match_exact_bytes() {
    assert_eq!(
        sha256(b"abc"),
        [
            0xba, 0x78, 0x16, 0xbf, 0x8f, 0x01, 0xcf, 0xea, 0x41, 0x41, 0x40, 0xde, 0x5d, 0xae,
            0x22, 0x23, 0xb0, 0x03, 0x61, 0xa3, 0x96, 0x17, 0x7a, 0x9c, 0xb4, 0x10, 0xff, 0x61,
            0xf2, 0x00, 0x15, 0xad
        ]
    );
    for wrong in [
        b"orbit/agent-v1/result\n".as_slice(),
        b"",
        &[0; MAX_PROOF_BYTES + 1],
        &sha256(ARTIFACT),
    ] {
        assert_eq!(
            m().submit_delivery_proof(Worker, 0, wrong),
            Err(Error::BadProof)
        );
    }
    let Change {
        event,
        next,
        payout,
    } = m().submit_delivery_proof(Worker, 999, ARTIFACT).unwrap();
    assert_eq!(event, Event::ProofSubmitted(sha256(ARTIFACT)));
    assert_eq!(next.state, Proven);
    assert_eq!(payout, None);
}

#[test]
fn only_worker_submits_and_employer_releases_a_proven_milestone() {
    for role in [Employer, Arbiter, Public] {
        assert_eq!(
            m().submit_delivery_proof(role, 10, ARTIFACT),
            Err(Error::BadRole)
        );
    }
    for role in [Worker, Arbiter, Public] {
        assert_eq!(proven().release_milestone(role), Err(Error::BadRole));
    }
    assert_eq!(m().release_milestone(Employer), Err(Error::BadState));
    let paid = proven().release_milestone(Employer).unwrap();
    assert_eq!(paid.next.state, Released);
    assert_eq!(paid.event, Event::Released);
    assert_eq!(paid.payout, Some((Worker, 45)));
}

#[test]
fn exactly_one_path_at_deadline_and_no_refund_after_proof() {
    assert_eq!(m().refund_expired(999), Err(Error::TooEarly));
    assert_eq!(
        m().submit_delivery_proof(Worker, 1000, ARTIFACT),
        Err(Error::Expired)
    );
    let change = m().refund_expired(1000).unwrap();
    assert_eq!(change.event, Event::Refunded);
    assert_eq!(change.payout, Some((Employer, 45)));
    assert_eq!(change.next.state, Refunded);
    assert_eq!(proven().refund_expired(u64::MAX), Err(Error::BadState));
}

#[test]
fn disputes_freeze_direct_paths_and_bind_both_possible_verdicts() {
    assert_eq!(m().raise_dispute(Worker), Err(Error::BadState));
    assert_eq!(proven().raise_dispute(Public), Err(Error::BadRole));
    assert_eq!(proven().raise_dispute(Arbiter), Err(Error::BadRole));
    for by in [Employer, Worker] {
        let pending = proven().raise_dispute(by).unwrap();
        assert_eq!(pending.event, Event::Disputed);
        assert_eq!(pending.payout, None);
        assert_eq!(pending.next.state, Disputed);
        assert_eq!(
            pending.next.release_milestone(Employer),
            Err(Error::BadState)
        );
        assert_eq!(pending.next.refund_expired(1001), Err(Error::BadState));
        for role in [Employer, Worker, Public] {
            assert_eq!(
                pending.next.resolve_dispute(role, true),
                Err(Error::BadRole)
            );
        }
        for (pay, recipient, outcome) in [(true, Worker, Released), (false, Employer, Refunded)] {
            let change = pending.next.resolve_dispute(Arbiter, pay).unwrap();
            assert_eq!(change.event, Event::Resolved(outcome));
            assert_eq!(change.payout, Some((recipient, 45)));
            assert_eq!(change.next.state, outcome);
            assert_eq!(
                change.next.resolve_dispute(Arbiter, !pay),
                Err(Error::BadState)
            );
        }
    }
}

#[test]
fn terminal_states_deny_every_replay_and_double_spend() {
    assert_eq!(
        proven().submit_delivery_proof(Worker, 999, ARTIFACT),
        Err(Error::BadState)
    );
    for terminal in [
        proven().release_milestone(Employer).unwrap().next,
        m().refund_expired(1000).unwrap().next,
    ] {
        assert!(terminal.submit_delivery_proof(Worker, 2, ARTIFACT).is_err());
        assert!(terminal.release_milestone(Employer).is_err());
        assert!(terminal.refund_expired(2000).is_err());
        assert!(terminal.raise_dispute(Worker).is_err());
        assert!(terminal.resolve_dispute(Arbiter, true).is_err());
    }
}

#[test]
fn callback_cannot_enter_during_token_transfer() {
    let mut busy = false;
    enter(busy).unwrap();
    busy = true;
    let paid = proven().release_milestone(Employer).unwrap();
    assert_eq!(enter(busy), Err(Error::Busy));
    assert_eq!(paid.next.release_milestone(Employer), Err(Error::BadState));
    busy = false;
    assert_eq!(enter(busy), Ok(()));
}

#[test]
fn exhaustive_reachable_paths_conserve_the_original_allocation() {
    fn explore(s: Milestone, paid: i128, depth: u8) -> usize {
        assert!(depth <= 3);
        let paths = [
            s.submit_delivery_proof(Worker, 999, ARTIFACT),
            s.release_milestone(Employer),
            s.refund_expired(1000),
            s.raise_dispute(Employer),
            s.resolve_dispute(Arbiter, true),
            s.resolve_dispute(Arbiter, false),
        ];
        let mut count = 0;
        for c in paths.into_iter().flatten() {
            count += explore(c.next, paid + c.payout.map(|p| p.1).unwrap_or(0), depth + 1);
        }
        if count == 0 {
            assert!(matches!(s.state, Released | Refunded));
            assert_eq!(paid, 45);
            return 1;
        }
        assert_eq!(paid, 0);
        count
    }
    assert_eq!(explore(m(), 0, 0), 4);
}
