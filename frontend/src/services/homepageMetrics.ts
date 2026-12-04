export type HomepagePlacement = "TOP_PICKS" | "ALTERNATIVES";
export type HomepageAction = "IMPRESSION" | "CLICK" | "SAVE" | "CART";

const API = import.meta.env.VITE_API_BASE_URL || "http://localhost:8080";
let csrfRequest: Promise<string> | undefined;

function csrfToken() {
  csrfRequest ??= fetch(`${API}/api/auth/csrf`, { credentials: "include" })
    .then(async (response) => {
      if (!response.ok) throw new Error("Unable to start the homepage activity request");
      const { token } = await response.json();
      return token as string;
    }).finally(() => { csrfRequest = undefined; });
  return csrfRequest;
}

export function recordHomepageActivity(exposureId: string, productId: number, placement: HomepagePlacement,
                                       slot: number, action: HomepageAction) {
  void csrfToken().then((token) => fetch(`${API}/api/recommendations/homepage-activity`, {
    method: "POST", credentials: "include", keepalive: true,
    headers: { "Content-Type": "application/json", "X-XSRF-TOKEN": token },
    body: JSON.stringify({ exposureId, productId, placement, slot, action }),
  })).catch(() => {});
}
