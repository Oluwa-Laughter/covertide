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
echo "Local chain ready on http://127.0.0.1:8545"
wait
