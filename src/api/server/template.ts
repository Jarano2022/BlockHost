import { TEMPLATE_CONFIGS, TemplateConfig } from './types';
import { ServerTemplate, JavaVersion } from '../types';

/**
 * Get template configuration
 */
export function getTemplateConfig(template: ServerTemplate): TemplateConfig {
  return TEMPLATE_CONFIGS[template];
}

/**
 * Validate template
 */
export function validateTemplate(template: string): template is ServerTemplate {
  return Object.keys(TEMPLATE_CONFIGS).includes(template);
}

/**
 * Validate Java version
 */
export function validateJavaVersion(javaVersion: string): javaVersion is JavaVersion {
  return ['JAVA_8', 'JAVA_11', 'JAVA_17', 'JAVA_21', 'JAVA_25'].includes(javaVersion);
}

/**
 * Get default Java version for template
 */
export function getDefaultJavaVersion(template: ServerTemplate): JavaVersion {
  const config = TEMPLATE_CONFIGS[template];
  if (config.template === 'BEDROCK') {
    return 'JAVA_17';
  }
  return 'JAVA_17';
}

/**
 * Check if Java version is compatible with template
 */
export function isJavaVersionCompatible(template: ServerTemplate, javaVersion: JavaVersion): boolean {
  const config = TEMPLATE_CONFIGS[template];
  const javaVersionKey = `JAVA_${javaVersion.split('_')[1]}`;
  return config.requiredVersions.includes(javaVersionKey.toLowerCase());
}

/**
 * List all available templates
 */
export function listTemplates(): TemplateConfig[] {
  return Object.values(TEMPLATE_CONFIGS);
}
