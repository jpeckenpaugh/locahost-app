#!/bin/sh
set -eu
cd "$(dirname "$0")"
docker run --rm -i --network none locahost-game node < cast-test.cjs
docker run --rm -i --network none locahost-game node < rotation-test.cjs
docker run --rm -i --network none locahost-game node < benefit-test.cjs
docker run --rm -i --network none locahost-game node < party-test.cjs
# Use a disposable world so a test never occupies a live player's character.
id=$(docker run -d --network none locahost-game)
trap 'docker rm -f "$id" >/dev/null' EXIT
test_world() {
    docker exec "$id" node -e '
        for (let i = 0; i < 100; i++) {
            try { if ((await fetch("http://127.0.0.1:8000/jetyum/")).ok) process.exit(0); }
            catch {}
            await new Promise(r => setTimeout(r, 100));
        }
        process.exit(1)'
    docker exec -i "$id" node --input-type=module < smoke.mjs
}
test_world
docker restart "$id" >/dev/null
test_world
