import { z } from "zod";

/** The parts of Elsewhere someone can turn off. Power isn't one: a sleep or a shutdown that is already set must stay in sight. */
export const FEATURE_IDS = ["devPreview", "cleanup", "lights", "keyboard", "gaming"] as const;
export type FeatureId = (typeof FEATURE_IDS)[number];

const on = z.boolean().default(true);
/** A feature that isn't mentioned is on, so an update never takes something away. */
export const FeaturesSchema = z.object({ devPreview: on, cleanup: on, lights: on, keyboard: on, gaming: on });
export type Features = z.infer<typeof FeaturesSchema>;

export const ALL_FEATURES: Features = FeaturesSchema.parse({});
