// Leave time for the request and response to travel between browser and Worker.
export const SUBMIT_WORKER_MS = 20_000;
export const SUBMIT_CLIENT_MS = SUBMIT_WORKER_MS + 5_000;
