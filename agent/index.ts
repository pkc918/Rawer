import process from "node:process";
import { serveStdio } from "./ipc/stdio.ts";

serveStdio(process.stdin);
