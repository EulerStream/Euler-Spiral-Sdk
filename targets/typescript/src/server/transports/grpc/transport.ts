import {
    BaseTransport,
    buildOrigin,
    buildSubscribeInput,
    ConnectionMode,
    DEFAULT_HOSTNAME,
    isLocalHost,
    type OutgoingCommand,
    type SpiralConnectionParameters,
    SpiralError,
    SpiralErrorCode,
    type SpiralEvent,
    type TransportOptions,
} from "../../../common";
import {
    Client,
    type ClientDuplexStream,
    type ClientReadableStream,
    credentials,
    type StatusObject,
} from "@grpc/grpc-js";
import {decodeEventFrame, encodeCommandFrame} from "./frames";
import {spiralGatewayService} from "./protocol";
import {GrpcTrailersSchema} from "./schemas";
import {buildGrpcMetadata, closeCodeOfGrpcStatus} from "./utilities";

export class GrpcTransport extends BaseTransport<SpiralEvent> {

    private readonly hostname: string;
    private client: Client | undefined;
    private call: ClientReadableStream<Uint8Array> | undefined;
    private writable: ClientDuplexStream<Uint8Array, Uint8Array> | undefined;

    constructor(private readonly parameters: SpiralConnectionParameters, options: TransportOptions = {}) {

        const hostname = options.hostname ?? DEFAULT_HOSTNAME;

        super(
            new URL(buildOrigin(
                "http",
                hostname,
            )),
            (data) => decodeEventFrame(data as Uint8Array) as SpiralEvent,
            options,
        );
        this.hostname = hostname;

    }

    protected openConnection(): void {

        const client = new Client(
            this.hostname,
            isLocalHost(this.hostname) ? credentials.createInsecure() : credentials.createSsl(),
        );
        const call = this.openCall(client);

        // The gateway sends its response headers once it admits the connection; a refusal arrives as a status alone
        call.on(
            "metadata",
            () => this.handleOpen(),
        );
        call.on(
            "data",
            (bytes: Uint8Array) => this.handleData(bytes),
        );
        call.on(
            "status",
            (status) => this.onStatus(status),
        );
        // grpc-js reports a non-OK status as an "error" too; the status event carries it
        call.on(
            "error",
            () => undefined,
        );

        this.client = client;
        this.call = call;

    }

    protected closeConnection(): void {

        const { call, client } = this;
        this.call = undefined;
        this.writable = undefined;
        this.client = undefined;

        if (!call) {
            return;
        }

        // An "error" with no listener throws, so the handlers are replaced rather than only removed
        call.removeAllListeners();
        call.on(
            "error",
            () => undefined,
        );
        call.cancel();
        client?.close();

    }

    protected writeCommand(command: OutgoingCommand): void {

        if (!this.writable) {
            throw new SpiralError(
                SpiralErrorCode.SPIRAL_ERROR_CODE_UNSUPPORTED,
                "A direct gRPC connection cannot send commands",
            );
        }

        this.writable.write(encodeCommandFrame(command));

    }

    private openCall(client: Client): ClientReadableStream<Uint8Array> {

        const { apiKey, jwtKey } = this.parameters.auth;
        const metadata = buildGrpcMetadata(
            {
                "x-api-key": apiKey,
                "x-jwt-key": jwtKey,
            },
        );

        if (this.parameters.mode === ConnectionMode.DIRECT) {
            const { path, requestSerialize, responseDeserialize } = spiralGatewayService.Direct;

            // A call has no URL, so what the URL would say goes in the command it opens with
            return client.makeServerStreamRequest(
                path,
                requestSerialize,
                responseDeserialize,
                encodeCommandFrame(
                    {
                        type: "SubscribeCommand",
                        payload: buildSubscribeInput(this.parameters),
                    },
                ),
                metadata,
            );
        }

        const { path, requestSerialize, responseDeserialize } = spiralGatewayService.Multiplexed;
        this.writable = client.makeBidiStreamRequest(
            path,
            requestSerialize,
            responseDeserialize,
            metadata,
        );

        return this.writable;

    }

    private onStatus(status: StatusObject): void {

        const { data } = GrpcTrailersSchema.safeParse(status.metadata.getMap());

        this.handleClose(
            data?.["spiral-close-code"] ?? closeCodeOfGrpcStatus(status.code),
            status.details,
        );

    }

}
