/** In-memory stand-in for Supabase Auth used by the integration tests. */
type User = { id: string; email: string; password?: string; user_metadata: Record<string, unknown> };

export const fake = {
  users: new Map<string, User>(),
  codes: new Map<string, string>(), // email -> last code
  session: null as string | null, // current user id
  sent: [] as { email: string; code: string }[],
  reset() {
    this.users.clear(); this.codes.clear(); this.session = null; this.sent = [];
  },
  lastCode(email: string) {
    return this.codes.get(email)!;
  },
  signInAs(id: string) {
    this.session = id;
  },
};

let counter = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;

export function createFakeClient() {
  return {
    auth: {
      async getUser() {
        const u = fake.session ? fake.users.get(fake.session) : null;
        return { data: { user: u ?? null }, error: null };
      },
      async signInWithOtp({ email, options }: { email: string; options: { shouldCreateUser: boolean; data?: Record<string, unknown> } }) {
        let user = [...fake.users.values()].find((u) => u.email === email);
        if (!user) {
          if (!options.shouldCreateUser) return { error: { code: "otp_disabled", message: "Signups not allowed for otp" } };
          user = { id: uuid(), email, user_metadata: options.data ?? {} };
          fake.users.set(user.id, user);
        }
        const code = String(100000 + Math.floor(Math.random() * 899999));
        fake.codes.set(email, code);
        fake.sent.push({ email, code });
        return { error: null };
      },
      async verifyOtp({ email, token }: { email: string; token: string }) {
        if (fake.codes.get(email) !== token) return { data: { user: null }, error: { code: "otp_expired", message: "Token has expired or is invalid" } };
        fake.codes.delete(email);
        const user = [...fake.users.values()].find((u) => u.email === email)!;
        fake.session = user.id;
        return { data: { user }, error: null };
      },
      async updateUser({ password }: { password?: string }) {
        const u = fake.session ? fake.users.get(fake.session) : null;
        if (!u) return { error: { code: "no_session", message: "Auth session missing" } };
        if (password && password === u.password) return { error: { code: "same_password", message: "same" } };
        if (password) u.password = password;
        return { error: null };
      },
      async signInWithPassword({ email, password }: { email: string; password: string }) {
        const u = [...fake.users.values()].find((x) => x.email === email);
        if (!u || u.password !== password) return { data: {}, error: { code: "invalid_credentials", message: "Invalid login credentials" } };
        fake.session = u.id;
        return { data: { user: u }, error: null };
      },
      async signOut() {
        fake.session = null;
        return { error: null };
      },
    },
  };
}

export const fakeAdmin = {
  auth: {
    admin: {
      async deleteUser(id: string) {
        fake.users.delete(id);
        return { error: null };
      },
    },
  },
};
