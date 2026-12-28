#![no_std]
//! Network-independent rules used by the Soroban contract in ./soroban.
//! Amounts are always integer base units. Times are UTC ledger seconds.

use sha2::{Digest, Sha256};

pub const MAX_MILESTONES: usize = 16;
pub const MAX_PROOF_BYTES: usize = 8192;
pub type Hash = [u8; 32];

#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum Role {
    Employer,
    Worker,
    Arbiter,
    Public,
}

#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum State {
    Locked,
    Proven,
    Disputed,
    Released,
    Refunded,
}

#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum Error {
    BadRole,
    BadCount,
    BadTerms,
    BadState,
    BadProof,
    Expired,
    TooEarly,
    Overflow,
    Busy,
}

#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub struct Terms {
    pub amount: i128,
    pub deadline: u64,
    pub commitment: Hash,
}

#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub struct Milestone {
    pub terms: Terms,
    pub state: State,
}

#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum Event {
    Created(i128),
    ProofSubmitted(Hash),
    Released,
    Refunded,
    Disputed,
    Resolved(State),
}

#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub struct Change {
    pub next: Milestone,
    pub event: Event,
    pub payout: Option<(Role, i128)>,
}

/// Validate identities before mapping an authenticated address to a role.
pub fn roles_distinct<T: PartialEq>(employer: &T, worker: &T, arbiter: &T) -> bool {
    employer != worker && employer != arbiter && worker != arbiter
}

pub fn enter(busy: bool) -> Result<(), Error> {
    if busy {
        Err(Error::Busy)
    } else {
        Ok(())
    }
}

pub fn create_escrow(role: Role, now: u64, terms: &[Terms]) -> Result<Event, Error> {
    require(role, Role::Employer)?;
    if terms.is_empty() || terms.len() > MAX_MILESTONES {
        return Err(Error::BadCount);
    }
    let mut total: i128 = 0;
    let mut previous = now;
    for (i, m) in terms.iter().enumerate() {
        if m.amount <= 0
            || m.deadline <= previous
            || m.commitment == [0; 32]
            || terms[..i].iter().any(|old| old.commitment == m.commitment)
        {
            return Err(Error::BadTerms);
        }
        total = total.checked_add(m.amount).ok_or(Error::Overflow)?;
        previous = m.deadline;
    }
    Ok(Event::Created(total))
}

pub fn sha256(delivery: &[u8]) -> Hash {
    Sha256::digest(delivery).into()
}

fn require(role: Role, expected: Role) -> Result<(), Error> {
    if role != expected {
        return Err(Error::BadRole);
    }
    Ok(())
}

impl Milestone {
    pub fn locked(terms: Terms) -> Self {
        Self {
            terms,
            state: State::Locked,
        }
    }

    fn change(&self, state: State, event: Event) -> Change {
        let payout = match state {
            State::Released => Some((Role::Worker, self.terms.amount)),
            State::Refunded => Some((Role::Employer, self.terms.amount)),
            _ => None,
        };
        Change {
            next: Self {
                terms: self.terms,
                state,
            },
            event,
            payout,
        }
    }

    fn expect(&self, state: State) -> Result<(), Error> {
        if self.state != state {
            return Err(Error::BadState);
        }
        Ok(())
    }

    /// The host hashes the supplied bytes. No entrypoint accepts a caller's
    /// unverified assertion that a digest was computed correctly.
    pub fn submit_delivery_proof(
        &self,
        role: Role,
        now: u64,
        delivery: &[u8],
    ) -> Result<Change, Error> {
        require(role, Role::Worker)?;
        self.expect(State::Locked)?;
        if now >= self.terms.deadline {
            return Err(Error::Expired);
        }
        if delivery.is_empty() || delivery.len() > MAX_PROOF_BYTES {
            return Err(Error::BadProof);
        }
        let digest = sha256(delivery);
        if digest != self.terms.commitment {
            return Err(Error::BadProof);
        }
        Ok(self.change(State::Proven, Event::ProofSubmitted(digest)))
    }

    pub fn release_milestone(&self, role: Role) -> Result<Change, Error> {
        require(role, Role::Employer)?;
        self.expect(State::Proven)?;
        Ok(self.change(State::Released, Event::Released))
    }

    /// Anyone can trigger a late refund. The recipient is fixed at creation.
    pub fn refund_expired(&self, now: u64) -> Result<Change, Error> {
        self.expect(State::Locked)?;
        if now < self.terms.deadline {
            return Err(Error::TooEarly);
        }
        Ok(self.change(State::Refunded, Event::Refunded))
    }

    pub fn raise_dispute(&self, role: Role) -> Result<Change, Error> {
        if !matches!(role, Role::Worker | Role::Employer) {
            return Err(Error::BadRole);
        }
        self.expect(State::Proven)?;
        Ok(self.change(State::Disputed, Event::Disputed))
    }

    pub fn resolve_dispute(&self, role: Role, pay_worker: bool) -> Result<Change, Error> {
        require(role, Role::Arbiter)?;
        self.expect(State::Disputed)?;
        let state = if pay_worker {
            State::Released
        } else {
            State::Refunded
        };
        Ok(self.change(state, Event::Resolved(state)))
    }
}
