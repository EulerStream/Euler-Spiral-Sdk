import {z} from "zod/v4";
import {ConnectionMode, EbayOptionsSchema, PlatformName, ShopeeOptionsSchema, TikTokOptionsSchema, Transport} from "./options";


// Each side rules out the other's key: without that, TypeScript lets an object with both through
const AuthSchema = z.xor(
    [
        z.object(
            {
                apiKey: z.string().min(1),
                jwtKey: z.never().optional(),
            },
        ),
        z.object(
            {
                jwtKey: z.string().min(1),
                apiKey: z.never().optional(),
            },
        ),
    ],
    {
        error: "You must provide either 'apiKey' or 'jwtKey', but not both.",
    },
);

const BaseSchema = z.object(
    {
        transport: z.enum(Transport),
        auth: AuthSchema,
    },
);

// Rooms are joined by command, which SSE cannot carry
const MultiplexedSchema = BaseSchema.extend(
    {
        mode: z.literal(ConnectionMode.MULTIPLEXED),
        transport: z.enum([Transport.WSS, Transport.GRPC]),
    },
);

const buildDirectSchema = <P extends PlatformName, O extends z.ZodType>(platform: P, options: O) => BaseSchema.extend(
    {
        mode: z.literal(ConnectionMode.DIRECT),
        platform: z.literal(platform),
        uniqueId: z.string(),
        options,
    },
);

const NoOptionsSchema = z.object({}).default({});

const DirectSchema = z.discriminatedUnion(
    "platform",
    [
        buildDirectSchema(
            PlatformName.TIKTOK,
            TikTokOptionsSchema.prefault({}),
        ),
        buildDirectSchema(
            PlatformName.TWITCH,
            NoOptionsSchema,
        ),
        buildDirectSchema(
            PlatformName.KICK,
            NoOptionsSchema,
        ),
        buildDirectSchema(
            PlatformName.YOUTUBE,
            NoOptionsSchema,
        ),
        buildDirectSchema(
            PlatformName.SHOPEE,
            ShopeeOptionsSchema.prefault({}),
        ),
        buildDirectSchema(
            PlatformName.WHATNOT,
            NoOptionsSchema,
        ),
        buildDirectSchema(
            PlatformName.EBAY,
            EbayOptionsSchema.prefault({}),
        ),
    ],
);

export const ConnectionSchema = z.discriminatedUnion(
    "mode",
    [
        MultiplexedSchema,
        DirectSchema,
    ],
);

/** What a caller writes: an option it leaves out takes its default */
export type SpiralConnectionInput = z.input<typeof ConnectionSchema>;
export type DirectConnectionInput = z.input<typeof DirectSchema>;

export type SpiralConnectionParameters = z.output<typeof ConnectionSchema>;
export type DirectConnectionParameters = z.output<typeof DirectSchema>;

/**
 * Omit on each member of a union. Omit alone merges the members into one, which loses what each mode and platform requires.
 */
export type OmitEach<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
