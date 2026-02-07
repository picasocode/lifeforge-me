import dotenv from 'dotenv'
import fs from 'fs'
import path from 'path'

import { getEnvVar, isDockerMode } from '@/utils/helpers'
import logger from '@/utils/logger'

import { ROOT_DIR } from './constants'

/**
 * Load local env only for non-docker usage
 */
dotenv.config({
  path: path.resolve(ROOT_DIR, 'env/.env.local'),
  quiet: true
})

/**
 * Base PocketBase directory
 *
 * Docker:
 *   PB_DIR=/pb_data (mounted volume)
 *
 * Local:
 *   database/
 */
export const PB_DIR = path.resolve(
  getEnvVar('PB_DIR', isDockerMode() ? '' : 'database')
)

/**
 * Actual PocketBase data directory
 */
export const PB_DATA_DIR = isDockerMode()
  ? PB_DIR
  : path.join(PB_DIR, 'pb_data')

/**
 * Migration directory
 */
export const PB_MIGRATIONS_DIR = path.join(PB_DATA_DIR, 'pb_migrations')

/**
 * PocketBase binary path
 *
 * Docker:
 *   injected from image
 *
 * Local:
 *   downloaded to PB_DIR/pocketbase
 */
export const PB_BINARY_PATH = path.resolve(
  process.env.PB_BINARY_PATH || path.join(PB_DIR, 'pocketbase')
)

/**
 * Full PocketBase URL
 *
 * IMPORTANT:
 * - This is a URL, NOT a CLI flag
 * - Used only for API connections
 */
export const PB_URL = getEnvVar('PB_HOST', 'http://localhost:8090')

/**
 * Extract host/port only if needed elsewhere
 */
const normalizedURL = PB_URL.replace(/^http:\/\//, '')
export const [PB_HOST, PB_PORT] = normalizedURL.split(':')

/**
 * PocketBase serve arguments
 *
 * ⚠️ DO NOT add network flags here
 * Docker networking is handled by docker-compose
 */
export const PB_KWARGS = [
  `--dir=${PB_DATA_DIR}`,
  `--migrationsDir=${PB_MIGRATIONS_DIR}`,
  '--automigrate=0'
]

/**
 * Sanity check for local development
 */
if (!isDockerMode()) {
  try {
    fs.accessSync(PB_DIR)
  } catch (error) {
    logger.error(`PB_DIR is not accessible: ${error}`)
    process.exit(1)
  }
}
