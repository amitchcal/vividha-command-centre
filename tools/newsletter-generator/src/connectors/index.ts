import { arxivConnector } from "./arxiv";
import { githubConnector } from "./github";
import { productHuntConnector } from "./producthunt";
import { webConnector } from "./web";
import { xConnector } from "./x";
import type { Connector } from "./types";

export const connectors: Connector[] = [webConnector, arxivConnector, githubConnector, productHuntConnector, xConnector];
