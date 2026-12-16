#![no_std]
use soroban_sdk::{contract, contractimpl, contracttype, symbol_short, Address, Env, Symbol};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum DataKey {
    Counter(Address),
    LastTag(Address),
}

#[contract]
pub struct ForkLabTarget;

#[contractimpl]
impl ForkLabTarget {
    /// Execute `iterations` deterministic state steps for `caller`, persist updated
    /// counter + tag in persistent storage, and emit a diagnostic event.
    /// Designed for live What-If CPU/RAM/Footprint replay & comparison.
    pub fn record_batch(env: Env, caller: Address, iterations: u32, payload_tag: Symbol) -> u64 {
        caller.require_auth();

        let key_cnt = DataKey::Counter(caller.clone());
        let key_tag = DataKey::LastTag(caller.clone());

        let mut acc: u64 = env.storage().persistent().get(&key_cnt).unwrap_or(0);
        let bounded = if iterations > 2000 { 2000 } else { iterations };
        for i in 0..bounded {
            acc = acc.wrapping_add((i as u64).wrapping_mul(31).wrapping_add(7));
        }

        env.storage().persistent().set(&key_cnt, &acc);
        env.storage().persistent().set(&key_tag, &payload_tag);
        env.storage().persistent().extend_ttl(&key_cnt, 17_280, 120_960);
        env.storage().persistent().extend_ttl(&key_tag, 17_280, 120_960);

        env.events().publish(
            (symbol_short!("fork_lab"), symbol_short!("batch"), caller),
            (bounded, acc, payload_tag),
        );

        acc
    }

    /// Read persisted counter and last tag for `caller`.
    pub fn get_state(env: Env, caller: Address) -> (u64, Symbol) {
        let cnt: u64 = env
            .storage()
            .persistent()
            .get(&DataKey::Counter(caller.clone()))
            .unwrap_or(0);
        let tag: Symbol = env
            .storage()
            .persistent()
            .get(&DataKey::LastTag(caller))
            .unwrap_or(symbol_short!("none"));
        (cnt, tag)
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::testutils::Address as _;

    #[test]
    fn test_record_batch_and_state() {
        let env = Env::default();
        env.mock_all_auths();

        let contract_id = env.register(ForkLabTarget, ());
        let client = ForkLabTargetClient::new(&env, &contract_id);
        let user = Address::generate(&env);

        let v1 = client.record_batch(&user, &5, &symbol_short!("alpha"));
        assert!(v1 > 0);
        let (cnt, tag) = client.get_state(&user);
        assert_eq!(cnt, v1);
        assert_eq!(tag, symbol_short!("alpha"));

        let v2 = client.record_batch(&user, &20, &symbol_short!("beta"));
        assert!(v2 > v1);
    }

    #[test]
    #[should_panic]
    fn test_record_batch_requires_auth() {
        let env = Env::default();
        let contract_id = env.register(ForkLabTarget, ());
        let client = ForkLabTargetClient::new(&env, &contract_id);
        let user = Address::generate(&env);
        client.record_batch(&user, &5, &symbol_short!("unauth"));
    }
}
