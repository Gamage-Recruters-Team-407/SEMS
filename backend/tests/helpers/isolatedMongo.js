import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "::1"]);

export const assertIsolatedMongoUri = (uri) => {
  let parsed;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error("Isolated tests require a verifiable MongoDB loopback URI.");
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    parsed.protocol !== "mongodb:"
    || !LOOPBACK_HOSTS.has(host)
    || !parsed.port
  ) {
    throw new Error("Refusing to connect an integration test to a non-isolated MongoDB target.");
  }

  return { host, port: parsed.port };
};

export const connectToIsolatedMongo = async (mongo) => {
  if (process.env.NODE_ENV !== "test" || !(mongo instanceof MongoMemoryServer)) {
    throw new Error("An active test-mode MongoMemoryServer is required.");
  }

  const uri = mongo.getUri();
  assertIsolatedMongoUri(uri);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });

  const connectedHost = String(mongoose.connection.host || "")
    .toLowerCase()
    .replace(/^\[|\]$/g, "");
  if (!LOOPBACK_HOSTS.has(connectedHost)) {
    await mongoose.disconnect();
    throw new Error("MongoDB connection did not resolve to a loopback test database.");
  }

  return mongoose.connection;
};
