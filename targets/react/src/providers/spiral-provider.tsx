import {createContext, useContext, type ReactNode} from "react";
import type {SpiralConnection} from "../core/connection";
import {MissingProviderError} from "../core/errors";


export interface SpiralProviderProps {
    connection: SpiralConnection;
    children?: ReactNode;
}


const SpiralContext = createContext<SpiralConnection | undefined>(undefined);


export function SpiralProvider({ connection, children }: SpiralProviderProps) {
    return (
        <SpiralContext.Provider value={connection}>
            {children}
        </SpiralContext.Provider>
    );
}

export function useSpiral(): SpiralConnection {

    const connection = useContext(SpiralContext);

    if (!connection) {
        throw new MissingProviderError("SpiralProvider");
    }

    return connection;

}
