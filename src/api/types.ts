/**
 * Server template types
 */
export type ServerTemplate = 'VANILLA' | 'FORGE' | 'FABRIC' | 'NEOFORGE' | 'BEDROCK';

/**
 * Server status types
 */
export type ServerStatus = 'PENDING' | 'STARTING' | 'RUNNING' | 'STOPPED' | 'ERROR' | 'DELETING';

/**
 * Java version types
 */
export type JavaVersion = 'JAVA_8' | 'JAVA_11' | 'JAVA_17' | 'JAVA_21' | 'JAVA_25';

/**
 * User role types
 */
export type UserRole = 'USER' | 'ADMIN';

/**
 * Mod type
 */
export type ModType = 'MOD' | 'PLUGIN';

/**
 * Extended Request type with user info
 */
declare global {
  namespace Express {
    interface Request {
      user?: {
        userId: string;
        email: string;
        role: UserRole;
      };
    }
  }
}

/**
 * Server creation request
 */
export interface CreateServerRequest {
  name: string;
  template: ServerTemplate;
  minecraftVersion?: string;
  loaderVersion?: string | null;
  javaVersion?: JavaVersion;
  cpuLimit?: number;
  ramLimit?: number;
}

/**
 * Server response
 */
export interface ServerResponse {
  id: string;
  name: string;
  template: ServerTemplate;
  javaVersion: JavaVersion;
  status: ServerStatus;
  minecraftVersion: string;
  loaderVersion?: string | null;
  port?: number;
  tunnelUrl?: string;
  cpuLimit: number;
  ramLimit: number;
  createdAt: Date;
  updatedAt: Date;
}
