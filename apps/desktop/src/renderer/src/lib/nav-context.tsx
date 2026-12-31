import { createContext, useContext } from "react";
import type { Destination } from "./nav";

const NavContext = createContext<(to: Destination) => void>(() => undefined);

export const NavProvider = NavContext.Provider;

export function useNavigate(): (to: Destination) => void {
  return useContext(NavContext);
}
