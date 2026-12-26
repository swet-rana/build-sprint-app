import {allowedAuthReturn} from '../src/auth-return.js';
import Google from "@auth/core/providers/google";
import { Password } from "@convex-dev/auth/providers/Password";
import { convexAuth } from "@convex-dev/auth/server";

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  callbacks:{async redirect({redirectTo}){return allowedAuthReturn(redirectTo,{siteUrl:process.env.SITE_URL,backendOrigin:process.env.CONVEX_SITE_URL});}},
  providers: [...(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET ? [Google] : []), Password({
    profile(params) {
      const email = String(params.email ?? "").trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
      return {email, ...(params.flow === "signUp" ? {name:String(params.name ?? "").trim().slice(0,100)} : {})};
    },
  })],
});
