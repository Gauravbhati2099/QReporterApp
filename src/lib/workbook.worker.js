import {
  PARSED_RESULT_CACHE_VERSION,
  readQuotationWorkbook,
} from './workbookParser'

const DATABASE_NAME = 'qreporter-local'
const STORE_NAME = 'workbooks'
const PARSED_CACHE_KEY = 'latest-parsed'

function openCacheDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Could not open workbook cache.'))
    request.onblocked = () => reject(new Error('Workbook cache is busy in another tab.'))
  })
}

function readParsedCache(file) {
  return openCacheDatabase().then((database) => new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly')
    const request = transaction.objectStore(STORE_NAME).get(PARSED_CACHE_KEY)
    let result

    request.onsuccess = () => {
      const cached = request.result
      if (
        cached?.version === PARSED_RESULT_CACHE_VERSION &&
        cached.name === file.name &&
        cached.size === file.size &&
        cached.lastModified === file.lastModified
      ) {
        result = cached.result
      }
    }
    transaction.oncomplete = () => {
      database.close()
      resolve(result ?? null)
    }
    transaction.onerror = () => {
      database.close()
      reject(transaction.error ?? new Error('Could not read the parsed workbook cache.'))
    }
    transaction.onabort = () => {
      database.close()
      reject(transaction.error ?? new Error('Reading the parsed workbook cache was cancelled.'))
    }
  }))
}

function writeParsedCache(file, result) {
  return openCacheDatabase().then((database) => new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    transaction.objectStore(STORE_NAME).put({
      version: PARSED_RESULT_CACHE_VERSION,
      name: file.name,
      size: file.size,
      lastModified: file.lastModified,
      result,
    }, PARSED_CACHE_KEY)
    transaction.oncomplete = () => {
      database.close()
      resolve()
    }
    transaction.onerror = () => {
      database.close()
      reject(transaction.error ?? new Error('Could not save the parsed workbook cache.'))
    }
    transaction.onabort = () => {
      database.close()
      reject(transaction.error ?? new Error('Saving the parsed workbook cache was cancelled.'))
    }
  }))
}

self.onmessage = async (event) => {
  try {
    const file = event.data
    let cachedResult = null
    try {
      cachedResult = await readParsedCache(file)
    } catch (error) {
      console.warn('Could not read the parsed workbook cache; parsing the source file instead.', error)
    }

    if (cachedResult) {
      self.postMessage({ result: cachedResult, cachePending: false })
      return
    }

    const result = await readQuotationWorkbook(file)
    self.postMessage({ result, cachePending: true })
    try {
      await writeParsedCache(file, result)
      self.postMessage({ cacheSaved: true })
    } catch (error) {
      self.postMessage({
        cacheError: error instanceof Error ? error.message : 'Could not save the parsed workbook cache.',
      })
    }
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : 'The workbook could not be loaded.',
    })
  }
}
