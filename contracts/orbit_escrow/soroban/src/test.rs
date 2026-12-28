extern crate std;

use super::*;
use ed25519_dalek::{Signer, SigningKey};
use sha2::{Digest, Sha256};
use soroban_sdk::{
    testutils::{
        storage::{Instance, Persistent},
        EnvTestConfig, Ledger, MockAuthInvoke, MuxedAddress as _,
    },
    xdr::{self, WriteXdr},
    IntoVal, TryFromVal, Val, Vec,
};
use std::{cell::Cell, rc::Rc};

const START: i64 = 100_000_000_000;
const PRICE: i128 = 12_000_000_000;

#[contracttype]
#[derive(Clone)]
struct AccountSignature {
    public_key: BytesN<32>,
    signature: BytesN<64>,
}

struct Principal {
    address: Address,
    key: SigningKey,
}

fn principal(e: &Env, index: u8) -> Principal {
    // Deterministic fixtures, instantiated only in the SDK ledger.
    let key = SigningKey::from_bytes(&[index; 32]);
    let id = xdr::AccountId(xdr::PublicKey::PublicKeyTypeEd25519(xdr::Uint256(
        key.verifying_key().to_bytes(),
    )));
    let account = xdr::AccountEntry {
        account_id: id.clone(),
        balance: START,
        seq_num: xdr::SequenceNumber(1),
        num_sub_entries: 0,
        inflation_dest: None,
        flags: 0,
        home_domain: Default::default(),
        thresholds: xdr::Thresholds([1, 1, 1, 1]),
        signers: Default::default(),
        ext: xdr::AccountEntryExt::V0,
    };
    let ledger_key = xdr::LedgerKey::Account(xdr::LedgerKeyAccount {
        account_id: id.clone(),
    });
    let entry = xdr::LedgerEntry {
        last_modified_ledger_seq: 1,
        data: xdr::LedgerEntryData::Account(account),
        ext: xdr::LedgerEntryExt::V0,
    };
    e.host()
        .add_ledger_entry(&Rc::new(ledger_key), &Rc::new(entry), None)
        .unwrap();
    Principal {
        address: Address::try_from_val(e, &xdr::ScAddress::Account(id)).unwrap(),
        key,
    }
}

struct Lab {
    e: Env,
    contract: Address,
    asset: Address,
    employer: Principal,
    worker: Principal,
    arbiter: Principal,
    nonce: Cell<i64>,
    answer: BytesN<30>,
    salt: BytesN<32>,
}
impl Lab {
    fn new() -> Self {
        let e = Env::new_with_config(EnvTestConfig {
            capture_snapshot_at_drop: false,
        });
        e.ledger().set_network_id(TESTNET);
        e.ledger().set_sequence_number(100);
        e.ledger().set_timestamp(1000);
        let employer = principal(&e, 1);
        let worker = principal(&e, 2);
        let arbiter = principal(&e, 3);
        let asset = e
            .deployer()
            .with_stellar_asset(Bytes::from_array(&e, &[0; 4]))
            .deploy();
        let contract = e.register(OrbitEscrow, ());
        assert_eq!(OrbitEscrowClient::new(&e, &contract).asset(), asset);
        let answer = BytesN::from_array(&e, &[0; 30]);
        let salt = BytesN::from_array(&e, &[71; 32]);
        Self {
            e,
            contract,
            asset,
            employer,
            worker,
            arbiter,
            nonce: Cell::new(0),
            answer,
            salt,
        }
    }
    fn c(&self) -> OrbitEscrowClient<'_> {
        OrbitEscrowClient::new(&self.e, &self.contract)
    }
    fn terms(&self, id: u64) -> Terms {
        Terms {
            id,
            employer: self.employer.address.clone(),
            worker: self.worker.address.clone(),
            arbiter: self.arbiter.address.clone(),
            amount: PRICE,
            dataset: BytesN::from_array(&self.e, &[42; 32]),
            threshold: 226,
            submit_by: 1100,
            reveal_by: 1200,
            arbitrate_by: 1300,
            default_worker: true,
        }
    }
    // Build the exact invocation tree, including the nested SAC transfer.
    // MockAuthInvoke is solely the SDK's XDR builder. The host performs real
    // account threshold, nonce, expiry and Ed25519 verification on AddressV2.
    fn signed(
        &self,
        who: &Principal,
        name: &str,
        args: Vec<Val>,
        subs: &[MockAuthInvoke],
    ) -> xdr::SorobanAuthorizationEntry {
        let root: xdr::SorobanAuthorizedInvocation = MockAuthInvoke {
            contract: &self.contract,
            fn_name: name,
            args,
            sub_invokes: subs,
        }
        .into();
        let nonce = self.nonce.get() + 1;
        self.nonce.set(nonce);
        let address: xdr::ScAddress = (&who.address).try_into().unwrap();
        let expiration = self.e.ledger().sequence() + 500;
        let preimage = xdr::HashIdPreimage::SorobanAuthorizationWithAddress(
            xdr::HashIdPreimageSorobanAuthorizationWithAddress {
                network_id: xdr::Hash(TESTNET),
                address: address.clone(),
                invocation: root.clone(),
                nonce,
                signature_expiration_ledger: expiration,
            },
        );
        let digest = Sha256::digest(preimage.to_xdr(xdr::Limits::none()).unwrap());
        let sign = AccountSignature {
            public_key: BytesN::from_array(&self.e, &who.key.verifying_key().to_bytes()),
            signature: BytesN::from_array(&self.e, &who.key.sign(&digest).to_bytes()),
        };
        let signature = soroban_sdk::vec![&self.e, sign].try_into().unwrap();
        xdr::SorobanAuthorizationEntry {
            root_invocation: root,
            credentials: xdr::SorobanCredentials::AddressV2(xdr::SorobanAddressCredentials {
                address,
                nonce,
                signature_expiration_ledger: expiration,
                signature,
            }),
        }
    }
    fn digest(&self, t: &Terms) -> BytesN<32> {
        self.e.as_contract(&self.contract, || {
            commitment(&self.e, t, &self.answer, &self.salt)
        })
    }
    fn route(&self, id: u64) -> MuxedAddress {
        MuxedAddress::new(&self.contract, id)
    }
    fn lock_sig(
        &self,
        t: &Terms,
        d: &BytesN<32>,
        r: &MuxedAddress,
    ) -> xdr::SorobanAuthorizationEntry {
        self.signed(
            &self.employer,
            "create_escrow",
            (t, d, r).into_val(&self.e),
            &[MockAuthInvoke {
                contract: &self.asset,
                fn_name: "transfer",
                args: (&t.employer, r, t.amount).into_val(&self.e),
                sub_invokes: &[],
            }],
        )
    }
    fn lock(&self, id: u64) {
        let t = self.terms(id);
        let d = self.digest(&t);
        let r = self.route(id);
        self.c()
            .set_auths(&[self.lock_sig(&t, &d, &r)])
            .create_escrow(&t, &d, &r);
    }
    fn prediction(&self, errors: u32) -> BytesN<30> {
        let mut p = [0u8; 30];
        for j in 0..errors as usize {
            p[j / 8] |= 128 >> (j % 8);
        }
        BytesN::from_array(&self.e, &p)
    }
    fn submit(&self, id: u64, errors: u32) {
        let p = self.prediction(errors);
        let auth = self.signed(
            &self.worker,
            "submit_prediction",
            (id, &p).into_val(&self.e),
            &[],
        );
        self.c().set_auths(&[auth]).submit_prediction(&id, &p);
    }
    fn reveal(&self, id: u64) -> u32 {
        let auth = self.signed(
            &self.employer,
            "reveal_and_settle",
            (id, &self.answer, &self.salt).into_val(&self.e),
            &[],
        );
        self.c()
            .set_auths(&[auth])
            .reveal_and_settle(&id, &self.answer, &self.salt)
    }
    fn dispute(&self, id: u64) {
        let w = &self.worker.address;
        let auth = self.signed(
            &self.worker,
            "raise_dispute",
            (id, w).into_val(&self.e),
            &[],
        );
        self.c().set_auths(&[auth]).raise_dispute(&id, w);
    }
    fn balances(&self, locked: i128, paid: i128) {
        let sac = token::Client::new(&self.e, &self.asset);
        assert_eq!(self.c().locked_total(), locked);
        assert_eq!(sac.balance(&self.contract), locked);
        assert_eq!(
            sac.balance(&self.employer.address),
            START as i128 - locked - paid
        );
        assert_eq!(sac.balance(&self.worker.address), START as i128 + paid);
        assert_eq!(sac.balance(&self.arbiter.address), START as i128);
    }
}

#[test]
fn equal_stakes_226_paid_225_refunded_with_conservation() {
    let l = Lab::new();
    l.lock(7);
    l.lock(u64::MAX);
    l.balances(2 * PRICE, 0);
    l.submit(7, 14);
    l.submit(u64::MAX, 15);
    assert_eq!(l.reveal(u64::MAX), 225);
    l.balances(PRICE, 0);
    assert_eq!(l.c().get_order(&u64::MAX).phase, Phase::Refunded);
    assert_eq!(l.c().get_order(&7).phase, Phase::Submitted);
    assert_eq!(l.reveal(7), 226);
    l.balances(0, PRICE);
    assert_eq!(l.c().get_order(&7).phase, Phase::Paid);
}

#[test]
fn unsigned_and_incomplete_nested_transfer_are_denied() {
    let l = Lab::new();
    let t = l.terms(1);
    let d = l.digest(&t);
    let r = l.route(1);
    assert!(l.c().set_auths(&[]).try_create_escrow(&t, &d, &r).is_err());
    let missing = l.signed(
        &l.employer,
        "create_escrow",
        (&t, &d, &r).into_val(&l.e),
        &[],
    );
    assert!(l
        .c()
        .set_auths(&[missing])
        .try_create_escrow(&t, &d, &r)
        .is_err());
    assert_eq!(l.c().try_get_order(&1), Err(Ok(Fault::Unknown)));
    l.balances(0, 0);
    l.lock(1);
    let p = l.prediction(14);
    let other = l.signed(
        &l.employer,
        "submit_prediction",
        (1u64, &p).into_val(&l.e),
        &[],
    );
    assert!(l
        .c()
        .set_auths(&[other])
        .try_submit_prediction(&1, &p)
        .is_err());
    assert_eq!(l.c().get_order(&1).phase, Phase::Locked);
}

#[test]
fn forged_signature_and_reused_nonce_fail_host_auth() {
    let l = Lab::new();
    l.lock(1);
    l.lock(2);
    let p = l.prediction(14);
    let mut forged = l.signed(
        &l.worker,
        "submit_prediction",
        (1u64, &p).into_val(&l.e),
        &[],
    );
    let xdr::SorobanCredentials::AddressV2(ref mut creds) = forged.credentials else {
        panic!()
    };
    // Preserve a well-formed signature and change the nonce after signing.
    creds.nonce += 1000;
    assert!(l
        .c()
        .set_auths(&[forged])
        .try_submit_prediction(&1, &p)
        .is_err());
    l.submit(1, 14);
    l.nonce.set(l.nonce.get() - 1);
    let reused = l.signed(
        &l.worker,
        "submit_prediction",
        (2u64, &p).into_val(&l.e),
        &[],
    );
    assert!(l
        .c()
        .set_auths(&[reused])
        .try_submit_prediction(&2, &p)
        .is_err());
    assert_eq!(l.c().get_order(&2).phase, Phase::Locked);
    l.submit(2, 15);
}

#[test]
fn changed_answer_or_salt_is_rejected_without_moving_xlm() {
    let l = Lab::new();
    l.lock(1);
    l.submit(1, 14);
    for (a, s) in [
        (l.prediction(1), l.salt.clone()),
        (l.answer.clone(), BytesN::from_array(&l.e, &[70; 32])),
    ] {
        let auth = l.signed(
            &l.employer,
            "reveal_and_settle",
            (1u64, &a, &s).into_val(&l.e),
            &[],
        );
        assert_eq!(
            l.c().set_auths(&[auth]).try_reveal_and_settle(&1, &a, &s),
            Err(Ok(Fault::BadCommitment))
        );
        l.balances(PRICE, 0);
        assert_eq!(l.c().get_order(&1).phase, Phase::Submitted);
    }
    assert!(l
        .c()
        .set_auths(&[])
        .try_reveal_and_settle(&1, &l.answer, &l.salt)
        .is_err());
    assert_eq!(l.reveal(1), 226);
}

#[test]
fn mux_id_owner_and_order_reuse_are_checked() {
    let l = Lab::new();
    let t = l.terms(1);
    let d = l.digest(&t);
    for bad in [
        l.route(2),
        MuxedAddress::new(&l.asset, 1),
        MuxedAddress::from(&l.contract),
    ] {
        assert_eq!(
            l.c().try_create_escrow(&t, &d, &bad),
            Err(Ok(Fault::WrongMux))
        );
    }
    l.lock(1);
    assert_eq!(
        l.c().try_create_escrow(&t, &d, &l.route(1)),
        Err(Ok(Fault::AlreadyUsed))
    );
    l.balances(PRICE, 0);
}

#[test]
fn invalid_terms_and_failing_transfer_leave_no_liability() {
    let l = Lab::new();
    let t = l.terms(1);
    let r = l.route(1);
    for bad in [
        Terms { id: 0, ..t.clone() },
        Terms {
            amount: 0,
            ..t.clone()
        },
        Terms {
            amount: -1,
            ..t.clone()
        },
        Terms {
            default_worker: false,
            ..t.clone()
        },
        Terms {
            threshold: 241,
            ..t.clone()
        },
        Terms {
            threshold: 0,
            ..t.clone()
        },
        Terms {
            worker: t.employer.clone(),
            ..t.clone()
        },
        Terms {
            worker: l.contract.clone(),
            ..t.clone()
        },
        Terms {
            submit_by: 1000,
            ..t.clone()
        },
        Terms {
            reveal_by: 1100,
            ..t.clone()
        },
        Terms {
            arbitrate_by: 1_000_000,
            ..t.clone()
        },
    ] {
        assert_eq!(
            l.c()
                .try_create_escrow(&bad, &l.digest(&bad), &l.route(bad.id)),
            Err(Ok(Fault::TermsInvalid))
        );
    }
    let too_much = Terms {
        amount: START as i128 + 1,
        ..t
    };
    let d = l.digest(&too_much);
    let auth = l.lock_sig(&too_much, &d, &r);
    assert!(l
        .c()
        .set_auths(&[auth])
        .try_create_escrow(&too_much, &d, &r)
        .is_err());
    assert_eq!(l.c().try_get_order(&1), Err(Ok(Fault::Unknown)));
    l.balances(0, 0);
}

#[test]
fn digest_binds_domain_and_entire_terms() {
    let l = Lab::new();
    let t = l.terms(1);
    let expected = l.digest(&t);
    for other in [
        l.terms(2),
        Terms {
            worker: t.arbiter.clone(),
            ..t.clone()
        },
        Terms {
            threshold: 224,
            ..t.clone()
        },
        Terms {
            amount: PRICE + 1,
            ..t.clone()
        },
        Terms {
            dataset: BytesN::from_array(&l.e, &[1; 32]),
            ..t.clone()
        },
        Terms {
            arbitrate_by: 1301,
            ..t.clone()
        },
    ] {
        assert_ne!(l.digest(&other), expected);
    }
    let second = l.e.register(OrbitEscrow, ());
    assert_ne!(
        l.e.as_contract(&second, || commitment(&l.e, &t, &l.answer, &l.salt)),
        expected
    );
    l.e.ledger().set_network_id([88; 32]);
    assert_ne!(l.digest(&t), expected);
}

#[test]
fn no_delivery_refund_is_permissionless_only_at_deadline() {
    let l = Lab::new();
    l.lock(1);
    assert_eq!(l.c().try_refund_expired(&1), Err(Ok(Fault::Deadline)));
    l.e.ledger().set_timestamp(1100);
    assert_eq!(
        l.c().try_submit_prediction(&1, &l.prediction(1)),
        Err(Ok(Fault::Deadline))
    );
    assert_eq!(l.c().set_auths(&[]).refund_expired(&1), Phase::Refunded);
    assert_eq!(l.c().try_refund_expired(&1), Err(Ok(Fault::BadState)));
    l.balances(0, 0);
}

#[test]
fn withheld_reveal_and_unanswered_dispute_both_default_to_worker() {
    let l = Lab::new();
    for i in [1, 2] {
        l.lock(i);
        l.submit(i, 0);
    }
    assert_eq!(
        l.c().try_raise_dispute(&2, &l.worker.address),
        Err(Ok(Fault::Deadline))
    );
    l.e.ledger().set_timestamp(1200);
    assert_eq!(
        l.c().try_reveal_and_settle(&1, &l.answer, &l.salt),
        Err(Ok(Fault::Deadline))
    );
    assert_eq!(
        l.c().try_raise_dispute(&2, &l.arbiter.address),
        Err(Ok(Fault::NotParty))
    );
    l.dispute(2);
    assert_eq!(l.c().try_settle_timeout(&2), Err(Ok(Fault::Deadline)));
    l.e.ledger().set_timestamp(1300);
    assert_eq!(
        l.c().try_resolve_dispute(&2, &true),
        Err(Ok(Fault::Deadline))
    );
    for i in [1, 2] {
        assert_eq!(l.c().set_auths(&[]).settle_timeout(&i), Phase::Paid);
        assert_eq!(l.c().try_settle_timeout(&i), Err(Ok(Fault::BadState)));
    }
    l.balances(0, 2 * PRICE);
}

#[test]
fn only_arbiter_can_issue_a_single_timed_ruling() {
    let l = Lab::new();
    for i in [1, 2] {
        l.lock(i);
        l.submit(i, 15);
    }
    l.e.ledger().set_timestamp(1201);
    for i in [1u64, 2] {
        l.dispute(i);
        let pay = i == 1;
        let auth = l.signed(&l.worker, "resolve_dispute", (i, pay).into_val(&l.e), &[]);
        assert!(l
            .c()
            .set_auths(&[auth])
            .try_resolve_dispute(&i, &pay)
            .is_err());
        let auth = l.signed(&l.arbiter, "resolve_dispute", (i, pay).into_val(&l.e), &[]);
        assert_eq!(
            l.c().set_auths(&[auth]).resolve_dispute(&i, &pay),
            if pay { Phase::Paid } else { Phase::Refunded }
        );
        assert_eq!(
            l.c().try_resolve_dispute(&i, &(!pay)),
            Err(Ok(Fault::BadState))
        );
    }
    l.balances(0, PRICE);
}

#[test]
fn prediction_is_immutable_and_scored_terminals_reject_every_exit() {
    let l = Lab::new();
    for (id, errors) in [(1, 0), (2, 240)] {
        l.lock(id);
        l.submit(id, errors);
        assert_eq!(
            l.c().try_submit_prediction(&id, &l.prediction(1)),
            Err(Ok(Fault::BadState))
        );
        assert_eq!(l.reveal(id), 240 - errors);
        assert_eq!(
            l.c().try_reveal_and_settle(&id, &l.answer, &l.salt),
            Err(Ok(Fault::BadState))
        );
        assert_eq!(l.c().try_refund_expired(&id), Err(Ok(Fault::BadState)));
        assert_eq!(l.c().try_settle_timeout(&id), Err(Ok(Fault::BadState)));
        assert_eq!(
            l.c().try_raise_dispute(&id, &l.worker.address),
            Err(Ok(Fault::BadState))
        );
        assert_eq!(
            l.c().try_resolve_dispute(&id, &true),
            Err(Ok(Fault::BadState))
        );
    }
    l.balances(0, PRICE);
}

#[test]
fn keeper_refreshes_persistent_order_and_instance_together() {
    let l = Lab::new();
    l.lock(1);
    let ttl = || {
        l.e.as_contract(&l.contract, || {
            (
                l.e.storage().persistent().get_ttl(&Key::Order(1)),
                l.e.storage().instance().get_ttl(),
            )
        })
    };
    let (order, instance) = ttl();
    assert!(order > 120_960 && instance > 120_960);
    l.e.ledger().set_sequence_number(100 + order * 3 / 4);
    let before = ttl();
    l.c().set_auths(&[]).keep_alive(&1);
    let after = ttl();
    assert!(after.0 > before.0 && after.1 > before.1);
}

#[test]
fn js_sdk_canonical_scval_vector_matches_host_sha256() {
    fn bytes<const N: usize>(e: &Env, s: &str) -> BytesN<N> {
        assert_eq!(s.len(), 2 * N);
        BytesN::from_array(
            e,
            &core::array::from_fn(|i| u8::from_str_radix(&s[2 * i..2 * i + 2], 16).unwrap()),
        )
    }
    let l = Lab::new();
    let e = &l.e;
    let contract = Address::from_str(
        e,
        "CB7CF3NO4364PW7XRUUF2LBUMZALXOOEHKJNO6S4LU377BVCKIZPEJS7",
    );
    e.register_at(&contract, OrbitEscrow, ());
    let terms = Terms {
        id: 977540111912244329,
        amount: PRICE,
        default_worker: true,
        threshold: 226,
        employer: Address::from_str(
            e,
            "GBIDAEZLGN4JWJY7YAUSW3WCNUP65WWXHFYEE3RM47FDWIMBBSV2PLWU",
        ),
        worker: Address::from_str(
            e,
            "GDT6ETXEFHB64Z7L2AX4NOWEYXBCQJ2ZSVXA44AZIPAMB4ONFZV7POEZ",
        ),
        arbiter: Address::from_str(
            e,
            "GBCIKF2OG6D4C24OD2CSZZESXNBIGC33BMU2PBCTXYVYSHHVNMU25RS3",
        ),
        dataset: bytes(
            e,
            "9b2701b6b3a1be8a0027f3c0e9ae0278223799e2017914309021925b8987b6c2",
        ),
        submit_by: 1798266000,
        reveal_by: 1798266300,
        arbitrate_by: 1798266600,
    };
    let answer = bytes(
        e,
        "bba32a12b854305f26ae9b4d26b81a48ecc58578f0a18516e9b89ac8aa01",
    );
    let digest = e.as_contract(&contract, || {
        commitment(e, &terms, &answer, &BytesN::from_array(e, &[0; 32]))
    });
    assert_eq!(
        digest,
        bytes(
            e,
            "fa64285b927480b5879e990d338fc28277a6a2b8c69cfcc28c8cdb4a239028e5"
        )
    );
}
