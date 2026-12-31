import type {ConnectionStatus} from "../core";
import {useConnectionStore} from "./use-connection-store";


/**
 * Hook for the current status of the underlying connection
 */
export function useConnectionStatus(): ConnectionStatus {

    // Re-render on changes to the status alone
    return useConnectionStore((state) => state.status);

}
