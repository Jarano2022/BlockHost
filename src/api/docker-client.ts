import Docker from 'dockerode';

export function createDockerClient(): Docker {
  const configuredHost = process.env.DOCKER_HOST;
  const socketPath = configuredHost?.startsWith('unix://')
    ? configuredHost.slice('unix://'.length)
    : configuredHost || '/var/run/docker.sock';

  return new Docker({ socketPath });
}
