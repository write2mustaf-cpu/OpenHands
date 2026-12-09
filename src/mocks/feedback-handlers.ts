import { http, HttpResponse } from "msw";
import { delay } from "./mock-delay";

export const FEEDBACK_HANDLERS = [
  http.post("*/api/submit-feedback", async () => {
    await delay(1200);
    return HttpResponse.json({
      statusCode: 200,
      body: { message: "Success", link: "fake-url.com", password: "abc123" },
    });
  }),

  http.post("*/api/submit-feedback", async () =>
    HttpResponse.json({ statusCode: 200 }, { status: 200 }),
  ),
];
