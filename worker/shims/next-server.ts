// Existing domain handlers use only NextResponse.json and NextRequest.nextUrl.
export type NextRequest = Request & { nextUrl: URL };
export const NextResponse = { json: (value: unknown, init?: ResponseInit) => Response.json(value, init) };
