import { ServerTemplate, JavaVersion } from '../types';

/**
 * Server template configuration
 */
export interface TemplateConfig {
  template: ServerTemplate;
  displayName: string;
  description: string;
  dockerfile: string;
  buildContext: string;
  port: number;
  requiredVersions: string[];
  envVars: Record<string, string>;
}

/**
 * Template configurations for different server types
 */
export const TEMPLATE_CONFIGS: Record<ServerTemplate, TemplateConfig> = {
  VANILLA: {
    template: 'VANILLA',
    displayName: 'Vanilla',
    description: 'Official Minecraft server',
    dockerfile: 'vanilla/Dockerfile',
    buildContext: 'docker/templates',
    port: 25565,
    requiredVersions: ['java8', 'java17', 'java21', 'java25'],
    envVars: {
      MEMORY: '1G'
    }
  },
  FORGE: {
    template: 'FORGE',
    displayName: 'Forge',
    description: 'Forge modpack server',
    dockerfile: 'forge/Dockerfile',
    buildContext: 'docker/templates',
    port: 25565,
    requiredVersions: ['java8', 'java17', 'java21', 'java25'],
    envVars: {
      MEMORY: '2G'
    }
  },
  FABRIC: {
    template: 'FABRIC',
    displayName: 'Fabric',
    description: 'Fabric modpack server',
    dockerfile: 'fabric/Dockerfile',
    buildContext: 'docker/templates',
    port: 25565,
    requiredVersions: ['java8', 'java17', 'java21', 'java25'],
    envVars: {
      MEMORY: '1G'
    }
  },
  NEOFORGE: {
    template: 'NEOFORGE',
    displayName: 'NeoForge',
    description: 'NeoForge modpack server',
    dockerfile: 'neoforge/Dockerfile',
    buildContext: 'docker/templates',
    port: 25565,
    requiredVersions: ['java8', 'java17', 'java21', 'java25'],
    envVars: {
      MEMORY: '2G'
    }
  },
  BEDROCK: {
    template: 'BEDROCK',
    displayName: 'Bedrock',
    description: 'Minecraft Bedrock Edition server',
    dockerfile: 'Dockerfile',
    buildContext: 'docker/templates/bedrock',
    port: 19132,
    requiredVersions: ['java11', 'java17'],
    envVars: {}
  }
};

/**
 * Java version to version string mapping
 */
export const JAVA_VERSION_MAP: Record<string, string> = {
  JAVA_8: 'java8',
  JAVA_11: 'java11',
  JAVA_17: 'java17',
  JAVA_21: 'java21',
  JAVA_25: 'java25'
};

/**
 * Server container configuration
 */
export interface ServerContainerConfig {
  serverId: string;
  name: string;
  template: ServerTemplate;
  javaVersion: JavaVersion;
  minecraftVersion: string;
  loaderVersion: string | null;
  eulaAccepted: boolean;
  dataDirectory: string;
  port: number;
  memory: string;
  cpuLimit: number;
  ramLimit: number;
  dataVolume: string;
  modVolume: string;
  ownerId: string;
  tunnelUrl?: string | null;
}
