import { spawn } from 'child_process'
import PocketBase from 'pocketbase'

import { downloadPocketBaseBinary } from '@/commands/db/functions/database-initialization/download-pocketbase'
import { PB_BINARY_PATH, PB_KWARGS } from '@/constants/db'
import { getEnvVars, isDockerMode } from '@/utils/helpers'
import logger from '@/utils/logger'

import executeCommand from './commands'
import { isContainerRunning, startService, stopService } from './docker'
import { killExistingProcess } from './helpers'

/**
 * Verifies if a PID is actually running and is a PocketBase process.
 */
function isValidPocketbaseProcess(pid: number): boolean {
  try {
    process.kill(pid, 0)

    const psResult = executeCommand(`ps -p ${pid} -o comm=`, {
      exitOnError: false
    })

    return psResult?.toLowerCase().includes('pocketbase') ?? false
  } catch {
    return false
  }
}

/**
 * Checks for running PocketBase instances.
 */
export function checkRunningPBInstances(exitOnError = true): boolean {
  try {
    const result = executeCommand(`pgrep -f "pocketbase serve"`, {
      exitOnError: false
    })

    if (!result?.trim()) {
      return false
    }

    const pids = result
      .trim()
      .split('\n')
      .map(pid => parseInt(pid.trim(), 10))
      .filter(pid => !isNaN(pid))

    const validPids = pids.filter(isValidPocketbaseProcess)

    if (validPids.length > 0) {
      if (exitOnError) {
        logger.error(
          `PocketBase is already running (PID: ${validPids.join(', ')})`
        )
        process.exit(1)
      }

      return true
    }
  } catch {
    // ignore
  }

  return false
}

/**
 * Starts a PocketBase server instance (LOCAL DEV ONLY).
 */
export async function startPBServer(): Promise<number> {
  logger.debug('Starting PocketBase server...')

  return new Promise((resolve, reject) => {
    const pbProcess = spawn(PB_BINARY_PATH, ['serve', ...PB_KWARGS], {
      stdio: ['ignore', 'pipe', 'pipe']
    })

    pbProcess.stdout?.on('data', data => {
      const output = data.toString()

      if (output.startsWith('Error:')) {
        reject(new Error(output.trim()))
        return
      }

      if (output.includes('Server started')) {
        logger.debug(`PocketBase server started (PID: ${pbProcess.pid})`)
        resolve(pbProcess.pid!)
      }

      if (output.includes('bind: address already in use')) {
        logger.error('Port 8090 is already in use')
        process.exit(1)
      }
    })

    pbProcess.stderr?.on('data', data => {
      reject(new Error(data.toString().trim()))
    })

    pbProcess.on('error', reject)

    pbProcess.on('exit', code => {
      if (code !== 0) {
        reject(new Error(`PocketBase exited with code ${code}`))
      }
    })
  })
}

/**
 * Starts PocketBase if not already running (LOCAL DEV ONLY).
 */
export async function startPocketbase(): Promise<(() => void) | null> {
  try {
    if (checkRunningPBInstances(false)) {
      logger.debug('PocketBase is already running')
      return null
    }

    await downloadPocketBaseBinary()
    const pbPid = await startPBServer()

    return () => {
      killExistingProcess(pbPid)
    }
  } catch (error) {
    logger.error(
      `Failed to start PocketBase server: ${
        error instanceof Error ? error.message : 'Unknown error'
      }`
    )
    process.exit(1)
  }
}

/**
 * Gets an authenticated PocketBase instance.
 *
 * In Docker mode:
 *  - NEVER stops lifeforge-db
 *  - NEVER starts PocketBase
 *  - ONLY connects to PB_HOST
 */
export default async function getPBInstance(
  createNewInstance = true
): Promise<{
  pb: PocketBase
  killPB: (() => void) | null
}> {
  const dockerMode = isDockerMode()
  let killPB: (() => void) | null = null

  if (!dockerMode && createNewInstance) {
    const isDBServiceRunning = isContainerRunning('lifeforge-db')

    if (isDBServiceRunning) {
      logger.debug('Stopping Docker service lifeforge-db...')
      stopService('lifeforge-db')
    }

    const stopPB = await startPocketbase()

    killPB = () => {
      stopPB?.()

      if (isDBServiceRunning) {
        logger.debug('Starting Docker service lifeforge-db...')
        startService('lifeforge-db')
      }
    }
  } else {
    logger.debug(
      dockerMode
        ? 'Docker mode detected – using existing PocketBase service'
        : 'Using external PocketBase instance'
    )
  }

  const { PB_HOST, PB_EMAIL, PB_PASSWORD } = getEnvVars(
    ['PB_HOST', 'PB_EMAIL', 'PB_PASSWORD'],
    {
      PB_HOST: 'http://localhost:8090'
    }
  )

  const pb = new PocketBase(PB_HOST)

  try {
    await pb
      .collection('_superusers')
      .authWithPassword(PB_EMAIL, PB_PASSWORD)

    if (!pb.authStore.isSuperuser || !pb.authStore.isValid) {
      throw new Error('Invalid credentials or insufficient permissions')
    }

    return { pb, killPB }
  } catch (error) {
    logger.error('PocketBase authentication failed')
    logger.debug(`Error details: ${error}`)
    process.exit(1)
  }
}
