// Public configuration — safe to expose in the browser.
// Real secrets (bot token, client secret, owner password) live only in
// Render's environment variables, never in this file. See README.md.
window.SITE_CONFIG = {
  // Discord invite link shown on the "DISCORD" button in the header.
  discordInviteUrl: "https://discord.gg/6QDqAeWWvS",

  // Contact links shown in the "CONTACT & RÉSEAUX" block.
  contactEmail: "contact@smizox-uefn.com",
  youtubeUrl: "https://youtube.com/@VOTRE-CHAINE",
  discordUrl: "https://discord.gg/6QDqAeWWvS",

  // Discord OAuth2 application (Discord Developer Portal -> OAuth2 -> General).
  // The client ID is public; it's fine here. The client secret is NOT — that
  // one only goes in Render's environment variables.
  discordClientId: "YOUR_DISCORD_CLIENT_ID",

  // Must exactly match a Redirect URI configured on the Discord application,
  // and the DISCORD_REDIRECT_URI env var on Render.
  discordRedirectUri: window.location.origin + "/api/discord-callback",
};
