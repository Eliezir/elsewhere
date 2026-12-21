import { createContext, type ComponentType } from "react";
import type { BodyProps } from "../parts";
import { ConsoleBody } from "./console";
import { CurrentBody } from "./current";
import { FieldGuideBody } from "./fieldGuide";
import { GhostRowsBody } from "./ghostRows";

export const PROJECT_VARIANTS = [
  { id: "current", name: "Current", Body: CurrentBody },
  { id: "guide", name: "Field guide", Body: FieldGuideBody },
  { id: "console", name: "Console", Body: ConsoleBody },
  { id: "ghosts", name: "Ghost rows", Body: GhostRowsBody },
] as const satisfies readonly { id: string; name: string; Body: ComponentType<BodyProps> }[];

export type ProjectVariantId = (typeof PROJECT_VARIANTS)[number]["id"];

/** Dev-only lab switch. Production renders "current" until a variant is promoted. */
export const ProjectsVariant = createContext<ProjectVariantId>("current");
