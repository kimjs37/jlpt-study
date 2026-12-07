export const credentials = (input: unknown) => {
  if (!input || typeof input !== "object") return null;
  const { username, password } = input as Record<string, unknown>;
  if (typeof username !== "string" || typeof password !== "string") return null;
  const name = username.trim().normalize("NFC");
  return /^[\p{L}\p{N}_.-]{3,32}$/u.test(name) && password.length >= 8 && password.length <= 128 ? { username: name, password } : null;
};
