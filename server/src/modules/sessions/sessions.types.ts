type sessionResponse = {
  id: string;
  userId: string;
  userAgent: string | null;
  ipAddress: string | null;
  expiresAt: Date;
  loginAt: Date;
};

type createSessionData = {
  id: string;
  userId: string;
  token: string;
  userAgent: string;
  ipAddress: string | null;
  expiresAt: Date;
};

export { sessionResponse, createSessionData };
