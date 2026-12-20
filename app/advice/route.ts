import { advisory } from "@/lib/pool/feeds.mjs";
import { serveFeed } from "@/lib/pool/serve";

export const dynamic = "force-dynamic";
export const maxDuration = 20;
export const GET = serveFeed("advice", advisory, 45);
