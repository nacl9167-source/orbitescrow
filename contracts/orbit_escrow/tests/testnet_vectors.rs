//! Cross-check the actual exported demo artifact bytes and nominal base units
//! against the Rust rules. No network client or Soroban host is involved.
use orbit_escrow::{create_escrow, sha256, Event, Milestone, Role, Terms};

const RECEIPT: &str = include_str!("../../../docs/CLASSIC_TESTNET_PROOF.json");
const MISSION: &str = include_str!("../../../src/mission.json");
const STROOPS: i128 = 10_000_000;
const SAMPLES: [&str; 4] = [
    "atlas-eval/v1 | dataset | 1200 clean records | split 80:20",
    "atlas-eval/v1 | benchmark | 240 cases | score 94.2%",
    "atlas-eval/v1 | safety | 48 checks | 0 critical findings",
    "atlas-eval/v1 | report | 4 sections | revision 1",
];

fn plan() -> [Terms; 4] {
    core::array::from_fn(|i| Terms {
        amount: [1200, 2400, 3000, 900][i] * STROOPS,
        deadline: 1000 + i as u64,
        commitment: sha256(SAMPLES[i].as_bytes()),
    })
}

#[test]
fn sha256_vectors_agree_with_the_saved_testnet_commitments() {
    for (item, sample) in plan().iter().zip(SAMPLES) {
        assert!(MISSION.contains(sample));
        let digest = item
            .commitment
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect::<String>();
        assert!(RECEIPT.contains(&digest));
    }
}

#[test]
fn four_independent_milestones_balance_in_integer_stroops() {
    let terms = plan();
    let created = create_escrow(Role::Employer, 0, &terms).unwrap();
    assert_eq!(created, Event::Created(7500 * STROOPS));
    let mut held = 7500 * STROOPS;
    let mut returned = 0;
    let mut paid = 0;
    for (i, item) in terms.into_iter().enumerate() {
        let row = Milestone::locked(item);
        let change = if i == 3 {
            row.refund_expired(item.deadline).unwrap()
        } else {
            assert!(row
                .submit_delivery_proof(Role::Worker, 1, SAMPLES[i + 1].as_bytes())
                .is_err());
            row.submit_delivery_proof(Role::Worker, 1, SAMPLES[i].as_bytes())
                .unwrap()
                .next
                .release_milestone(Role::Employer)
                .unwrap()
        };
        let (to, amount) = change.payout.unwrap();
        match to {
            Role::Worker => paid += amount,
            Role::Employer => returned += amount,
            _ => panic!("unexpected recipient"),
        }
        held -= amount;
        assert_eq!(held + paid + returned, 7500 * STROOPS);
        assert!(change.next.refund_expired(item.deadline).is_err());
    }
    assert_eq!((held, paid, returned), (0, 6600 * STROOPS, 900 * STROOPS));
}
