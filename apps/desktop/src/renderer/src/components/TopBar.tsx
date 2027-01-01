/** The page title, over the picture. Pages don't repeat it. */
export const TopBar = ({ title }: { title: string }) => <header className={"top-bar drag " + window.api.platform}><h1>{title}</h1></header>;
