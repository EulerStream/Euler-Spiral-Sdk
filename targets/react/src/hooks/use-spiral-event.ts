import {useEffect} from "react";
import type {SpiralClientEvent} from "@eulerstream/euler-spiral-sdk/browser";
import type {SpiralEventListener} from "../core/connection";
import {useSpiral} from "../providers/spiral-provider";


/**
 * Listen to an event of every subscribed room for as long as the component is mounted
 *
 * @param names The event's name, e.g. SpiralClientEvent.GLOBAL_MESSAGE_SENT, or several names
 * @param listener What is called with each one
 */
export function useSpiralEvent<K extends SpiralClientEvent>(names: K | readonly K[], listener: SpiralEventListener<K>): void {

    const connection = useSpiral();

    useEffect(
        () => connection.on(
            names,
            listener,
        ),
        [connection, names, listener],
    );

}
