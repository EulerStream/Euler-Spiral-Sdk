import {existsSync, readdirSync, statSync} from "node:fs";
import {join} from "node:path";
import type {TestProject} from "vitest/node";
import {startBrowserGateway} from "./browser-gateway";


const SOURCE_DIRECTORY = "src";
const BUILT_DIRECTORY = "dist";



function modifiedTimes(directory: string): number[] {

    const entries = readdirSync(
        directory,
        {
            recursive: true,
            withFileTypes: true,
        },
    );

    return entries.filter((entry) => entry.isFile()).map((entry) => statSync(join(
        entry.parentPath,
        entry.name,
    )).mtimeMs);

}

// The specs load a package's dist, which only a build writes. One that is older than src would pass or
// fail for code that is no longer there, so the run is refused instead.
function assertBuilt(root: string): void {

    const builtDirectory = join(
        root,
        BUILT_DIRECTORY,
    );
    const built = existsSync(builtDirectory) ? modifiedTimes(builtDirectory) : [];
    const source = modifiedTimes(join(
        root,
        SOURCE_DIRECTORY,
    ));

    if (built.length === 0 || Math.min(...built) < Math.max(...source)) {
        throw new Error(`${builtDirectory} is missing or older than its ${SOURCE_DIRECTORY}: build the package before running the browser specs`);
    }

}


// Runs in Node beside the browser: the gateway lives here, and the specs are handed its address
export default async function setup(project: TestProject): Promise<() => Promise<void>> {

    assertBuilt(project.config.root);
    const gateway = await startBrowserGateway();
    project.provide(
        "gatewayHost",
        gateway.host,
    );

    return () => gateway.stop();

}
