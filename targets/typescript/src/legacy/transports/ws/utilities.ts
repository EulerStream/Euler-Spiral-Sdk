import {LegacyDefaults, WebSocketFeatureFlagsSchema, WebSocketOptions} from "../../schemas/options";
import {buildOrigin, buildQuery} from "../../../common";

/**
 * The ws.eulerstream.com URL, feature flags flattened to features.<flag>=…
 */
export function createLegacyUrl(options: WebSocketOptions, hostname: string = LegacyDefaults.hostname): URL {
    const url = new URL(buildOrigin(
        "ws",
        hostname,
    ));
    url.search = buildQuery(
        {
            ...options,
            features: {
                ...WebSocketFeatureFlagsSchema.parse({}),
                ...options.features,
            },
        },
    ).toString();

    return url;
}
