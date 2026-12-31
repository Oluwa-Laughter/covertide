#!/usr/bin/env bash
# A local chain with Zama's cleartext test contracts, test USD, CoverPlans and CoverLoans. For app development only.
# Values are not really encrypted here. Leave it running, then start the app with `pnpm dev:local`.
set -euo pipefail
cd "$(dirname "$0")"
FORGE=${FORGE:-forge}
ANVIL=${ANVIL:-anvil}
ME=0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266 # anvil's first account, already unlocked on the local node
$ANVIL --silent --block-time 1 --code-size-limit 100000 &
trap 'kill $!' EXIT
sleep 2
# The test stack asks Foundry's cheatcode address one yes-or-no question, which does not exist on a plain node. Answer no.
curl -sf -H 'content-type: application/json' http://127.0.0.1:8545 -o /dev/null \
  -d '{"jsonrpc":"2.0","id":1,"method":"anvil_setCode","params":["0x7109709ECfa91a80626fF3989D68f67F5b1DD12D","0x60205ff3"]}'
LOCAL_STACK=true $FORGE test --match-contract LocalStack >/dev/null
$FORGE script script/DeployLocal.s.sol --rpc-url http://127.0.0.1:8545 --unlocked --sender $ME --broadcast >/dev/null

# Put $10,000 in the lending pool. Not in the script above, because forge cannot simulate the encrypted part.
USD=0x5FbDB2315678afecb367f032d93F642f64180aa3
TOKEN=0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512
word() { printf '%064s' "$1" | tr ' ' 0; }
call() { # contract, function selector, address, amount in hex
  curl -sf -H 'content-type: application/json' http://127.0.0.1:8545 -o /dev/null \
    -d "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"eth_sendTransaction\",\"params\":[{\"from\":\"$ME\",\"to\":\"$1\",\"gas\":\"0x1e8480\",\"data\":\"$2$(word "${3#0x}")$(word "$4")\"}]}"
}
call $USD 0x40c10f19 $ME 2540be400                                          # mint
call $USD 0x095ea7b3 $TOKEN 2540be400                                       # approve
call $TOKEN 0xbf376c7a 0x5FC8d32690cc91D4c39d9d3abcBD16989F875707 2540be400 # wrap, straight to CoverLoans
echo "Local chain ready on http://127.0.0.1:8545"
wait
