#![no_std]
//! ORBITESCROW • fixed-size, commit-before-predict binary evaluation on Testnet.
//! The only asset is the network's native SAC. No upgrade key or asset setter.
use soroban_sdk::{
    contract, contracterror, contractevent, contractimpl, contracttype, symbol_short, token,
    xdr::ToXdr, Address, Bytes, BytesN, Env, Executable, MuxedAddress, Symbol,
};

// SHA256 of the Stellar Testnet passphrase. The constructor refuses any other network.
const TESTNET: [u8; 32] = [
    206, 224, 48, 45, 89, 132, 77, 50, 189, 202, 145, 92, 130, 3, 221, 68, 179, 63, 187, 126, 220,
    25, 5, 30, 163, 122, 190, 223, 40, 236, 212, 114,
];
const MAX_SECONDS: u64 = 604_800;
const TARGET_LEDGERS: u32 = 518_400;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Terms {
    pub id: u64,
    pub employer: Address,
    pub worker: Address,
    pub arbiter: Address,
    /// Integer stroops. One XLM is ten million stroops.
    pub amount: i128,
    pub dataset: BytesN<32>,
    pub threshold: u32,
    pub submit_by: u64,
    pub reveal_by: u64,
    pub arbitrate_by: u64,
    /// Withholding the answer must never be a unilateral refund option.
    pub default_worker: bool,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Phase {
    Locked,
    Submitted,
    Disputed,
    Paid,
    Refunded,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Order {
    pub terms: Terms,
    pub commitment: BytesN<32>,
    pub phase: Phase,
    pub created_at: u64,
    pub submitted_at: Option<u64>,
    pub prediction: Option<BytesN<30>>,
    pub answer: Option<BytesN<30>>,
    pub salt: Option<BytesN<32>>,
    pub correct: Option<u32>,
    pub settled_at: Option<u64>,
    pub decision: Option<Symbol>,
}

#[contracttype]
enum Key {
    Native,
    Total,
    Order(u64),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Fault {
    BadState = 1,
    BadCommitment = 2,
    TermsInvalid = 3,
    WrongMux = 4,
    AlreadyUsed = 5,
    Unknown = 6,
    Deadline = 7,
    NotParty = 8,
    Invariant = 9,
    WrongNetwork = 10,
}

#[contractevent(topics = ["orbit"])]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Receipt {
    #[topic]
    pub id: u64,
    #[topic]
    pub action: Symbol,
    pub phase: Phase,
    pub amount: i128,
    pub correct: Option<u32>,
    pub at: u64,
    pub locked: i128,
}

#[contract]
pub struct OrbitEscrow;

fn native(e: &Env) -> Address {
    e.storage().instance().get(&Key::Native).unwrap()
}
fn total(e: &Env) -> i128 {
    e.storage().instance().get(&Key::Total).unwrap_or(0)
}
fn load(e: &Env, id: u64) -> Result<Order, Fault> {
    e.storage()
        .persistent()
        .get(&Key::Order(id))
        .ok_or(Fault::Unknown)
}

fn extend(e: &Env, id: u64) {
    let target = TARGET_LEDGERS.min(e.storage().max_ttl());
    e.storage().instance().extend_ttl(target / 2, target);
    e.storage()
        .persistent()
        .extend_ttl(&Key::Order(id), target / 2, target);
}
fn record(e: &Env, o: &Order, action: Symbol) {
    let id = o.terms.id;
    e.storage().persistent().set(&Key::Order(id), o);
    extend(e, id);
    Receipt {
        id,
        action,
        phase: o.phase,
        amount: o.terms.amount,
        correct: o.correct,
        at: e.ledger().timestamp(),
        locked: total(e),
    }
    .publish(e);
}

// Canonical ScVal vector XDR commits to every term, including role order,
// dataset, threshold, routing id, time windows and the timeout policy.
fn commitment(e: &Env, t: &Terms, answer: &BytesN<30>, salt: &BytesN<32>) -> BytesN<32> {
    let mut data = Bytes::from(answer);
    data.append(&Bytes::from(salt));
    data.append(
        &(
            Symbol::new(e, "orbit_commit_v1"),
            e.ledger().network_id(),
            e.current_contract_address(),
            t.clone(),
        )
            .to_xdr(e),
    );
    e.crypto().sha256(&data).to_bytes()
}

fn score(a: &BytesN<30>, p: &BytesN<30>) -> u32 {
    let a = a.to_array();
    let p = p.to_array();
    let mut n = 240;
    for i in 0..30 {
        n -= (a[i] ^ p[i]).count_ones();
    }
    n
}

// Effects before transfer. A failed SAC invocation rolls back order, total and
// events together. The only external contract is the derived native SAC.
// Account-only principals prevent custom auth callbacks during a transition.
fn finish(e: &Env, mut o: Order, worker: bool, action: Symbol) -> Result<Phase, Fault> {
    let amount = o.terms.amount;
    let remaining = total(e)
        .checked_sub(amount)
        .filter(|n| *n >= 0)
        .ok_or(Fault::Invariant)?;
    o.phase = if worker { Phase::Paid } else { Phase::Refunded };
    o.settled_at = Some(e.ledger().timestamp());
    o.decision = Some(action.clone());
    e.storage().instance().set(&Key::Total, &remaining);
    record(e, &o, action);
    let recipient = if worker {
        &o.terms.worker
    } else {
        &o.terms.employer
    };
    token::Client::new(e, &native(e)).transfer(&e.current_contract_address(), recipient, &amount);
    Ok(o.phase)
}

#[contractimpl]
impl OrbitEscrow {
    pub fn __constructor(e: Env) -> Result<(), Fault> {
        if e.ledger().network_id().to_array() != TESTNET {
            return Err(Fault::WrongNetwork);
        }
        // Asset::Native has XDR discriminant 0 and no payload.
        let asset = e
            .deployer()
            .with_stellar_asset(Bytes::from_array(&e, &[0; 4]))
            .deployed_address();
        e.storage().instance().set(&Key::Native, &asset);
        Ok(())
    }

    pub fn create_escrow(
        e: Env,
        terms: Terms,
        digest: BytesN<32>,
        route: MuxedAddress,
    ) -> Result<(), Fault> {
        let t = &terms;
        if route.address() != e.current_contract_address() || route.id() != Some(t.id) {
            return Err(Fault::WrongMux);
        }
        if e.storage().persistent().has(&Key::Order(t.id)) {
            return Err(Fault::AlreadyUsed);
        }
        let now = e.ledger().timestamp();
        if t.id == 0
            || t.amount <= 0
            || t.amount > i64::MAX as i128
            || !(1..=240).contains(&t.threshold)
            || !t.default_worker
            || t.worker == t.employer
            || t.employer == t.arbiter
            || t.worker == t.arbiter
            || t.dataset.to_array() == [0; 32]
            || digest.to_array() == [0; 32]
            || !(now < t.submit_by && t.submit_by < t.reveal_by && t.reveal_by < t.arbitrate_by)
            || t.arbitrate_by - now > MAX_SECONDS
            || [&t.employer, &t.worker, &t.arbiter]
                .iter()
                .any(|a| !matches!(a.executable(), Some(Executable::Account)))
        {
            return Err(Fault::TermsInvalid);
        }
        t.employer.require_auth();
        let locked = total(&e).checked_add(t.amount).ok_or(Fault::Invariant)?;
        let order = Order {
            terms: t.clone(),
            commitment: digest,
            phase: Phase::Locked,
            created_at: now,
            submitted_at: None,
            prediction: None,
            answer: None,
            salt: None,
            correct: None,
            settled_at: None,
            decision: None,
        };
        e.storage().instance().set(&Key::Total, &locked);
        record(&e, &order, symbol_short!("lock"));
        token::Client::new(&e, &native(&e)).transfer(&t.employer, &route, &t.amount);
        Ok(())
    }

    pub fn submit_prediction(e: Env, id: u64, prediction: BytesN<30>) -> Result<(), Fault> {
        let mut o = load(&e, id)?;
        if o.phase != Phase::Locked {
            return Err(Fault::BadState);
        }
        let now = e.ledger().timestamp();
        if now >= o.terms.submit_by {
            return Err(Fault::Deadline);
        }
        o.terms.worker.require_auth();
        o.prediction = Some(prediction);
        o.submitted_at = Some(now);
        o.phase = Phase::Submitted;
        record(&e, &o, symbol_short!("predict"));
        Ok(())
    }

    pub fn reveal_and_settle(
        e: Env,
        id: u64,
        answer: BytesN<30>,
        salt: BytesN<32>,
    ) -> Result<u32, Fault> {
        let mut o = load(&e, id)?;
        if o.phase != Phase::Submitted {
            return Err(Fault::BadState);
        }
        if e.ledger().timestamp() >= o.terms.reveal_by {
            return Err(Fault::Deadline);
        }
        o.terms.employer.require_auth();
        if commitment(&e, &o.terms, &answer, &salt) != o.commitment {
            return Err(Fault::BadCommitment);
        }
        let correct = score(&answer, o.prediction.as_ref().ok_or(Fault::Invariant)?);
        let pay = correct >= o.terms.threshold;
        o.correct = Some(correct);
        o.answer = Some(answer);
        o.salt = Some(salt);
        finish(&e, o, pay, symbol_short!("score"))?;
        Ok(correct)
    }

    // Permissionless keepers can trigger timers, but cannot choose a recipient.
    pub fn refund_expired(e: Env, id: u64) -> Result<Phase, Fault> {
        let o = load(&e, id)?;
        if o.phase != Phase::Locked {
            return Err(Fault::BadState);
        }
        if e.ledger().timestamp() < o.terms.submit_by {
            return Err(Fault::Deadline);
        }
        finish(&e, o, false, symbol_short!("missed"))
    }

    pub fn raise_dispute(e: Env, id: u64, party: Address) -> Result<(), Fault> {
        let mut o = load(&e, id)?;
        if o.phase != Phase::Submitted {
            return Err(Fault::BadState);
        }
        let now = e.ledger().timestamp();
        if now < o.terms.reveal_by || now >= o.terms.arbitrate_by {
            return Err(Fault::Deadline);
        }
        if party != o.terms.employer && party != o.terms.worker {
            return Err(Fault::NotParty);
        }
        party.require_auth();
        o.phase = Phase::Disputed;
        record(&e, &o, symbol_short!("dispute"));
        Ok(())
    }

    pub fn resolve_dispute(e: Env, id: u64, pay_worker: bool) -> Result<Phase, Fault> {
        let o = load(&e, id)?;
        if o.phase != Phase::Disputed {
            return Err(Fault::BadState);
        }
        if e.ledger().timestamp() >= o.terms.arbitrate_by {
            return Err(Fault::Deadline);
        }
        o.terms.arbiter.require_auth();
        finish(&e, o, pay_worker, symbol_short!("ruling"))
    }

    pub fn settle_timeout(e: Env, id: u64) -> Result<Phase, Fault> {
        let o = load(&e, id)?;
        if !matches!(o.phase, Phase::Submitted | Phase::Disputed) {
            return Err(Fault::BadState);
        }
        if e.ledger().timestamp() < o.terms.arbitrate_by {
            return Err(Fault::Deadline);
        }
        let pay = o.terms.default_worker;
        finish(&e, o, pay, symbol_short!("default"))
    }

    pub fn keep_alive(e: Env, id: u64) -> Result<(), Fault> {
        load(&e, id)?;
        extend(&e, id);
        Ok(())
    }
    pub fn get_order(e: Env, id: u64) -> Result<Order, Fault> {
        load(&e, id)
    }
    pub fn locked_total(e: Env) -> i128 {
        total(&e)
    }
    pub fn asset(e: Env) -> Address {
        native(&e)
    }
}

#[cfg(test)]
mod test;
