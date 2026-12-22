# The ten streams, filled in

Stand-ins for what the ten streams will put in the files they own: the three registries (`src/ui/ext/streams/<id>.tsx`,
`src/export/contrib/<id>.ts`, `src/feasibility/checks/<id>.ts`) and the seam 6 contract files. One file per stream.

`plugin.ts` swaps each of those source files for its stand-in while the tests load. `vitest.config.ts` is the test
run that uses it. `tests/v1/foundation/filledStreams.test.ts` starts that run over the foundation suite and the older
build pack tests, and expects it to pass: a frozen test may check the app's own machinery, never what a stream's
file holds.

Nothing here is product code, and nothing here is a design for a stream. Each stand-in only has to be a legal use
of the contract: the right types, its own slots, its own pack paths, its own check ids.

    npx vitest run --config tests/v1/_kit/filled/vitest.config.ts
    POIARA_FILLED_ALL=1 npx vitest run --config tests/v1/_kit/filled/vitest.config.ts    # every unit test, about a minute

What it cannot show: a stream also changes real files it owns (the store, the guide, the parts catalogue, the
firmware). A frozen test that pins one of those is found only when that stream runs the suite.
