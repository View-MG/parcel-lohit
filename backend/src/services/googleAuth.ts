import { google } from "googleapis";
import { env } from "../config/env";

const createGoogleAuth = () =>
  new google.auth.GoogleAuth({
    keyFile: env.credentialsPath,
    scopes: [
      "https://www.googleapis.com/auth/spreadsheets",
      "https://www.googleapis.com/auth/drive"
    ]
  });

let authClient: ReturnType<typeof createGoogleAuth> | undefined;

export const getGoogleAuth = () => {
  if (!authClient) {
    authClient = createGoogleAuth();
  }

  return authClient;
};
