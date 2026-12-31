import {useStore} from "zustand";
import type {SpiralConnectionState} from "../core";
import {useSpiral} from "../providers";


/**
 * Hook for one part of the underlying connection's state
 *
 * @param selector Picks the part out of the state. The component re-renders only when that part changes
 */
export function useConnectionStore<T>(selector: (state: SpiralConnectionState) => T): T {

    // Grab the Spiral store
    const { store } = useSpiral();

    // Re-render on changes to what the selector picks
    return useStore(
        store,
        selector,
    );

}
