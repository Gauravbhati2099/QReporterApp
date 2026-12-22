export function readWorkbookInWorker(file) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./workbook.worker.js', import.meta.url), {
      type: 'module',
    })

    let resultDelivered = false
    const finishWorker = () => worker.terminate()
    worker.onmessage = (event) => {
      if (event.data.result) {
        resultDelivered = true
        resolve(event.data.result)
        if (!event.data.cachePending) finishWorker()
        return
      }

      if (event.data.cacheSaved) {
        finishWorker()
      } else if (event.data.cacheError) {
        console.warn(`Parsed workbook cache was not saved: ${event.data.cacheError}`)
        finishWorker()
      } else if (event.data.error) {
        finishWorker()
        if (resultDelivered) {
          console.error(`Workbook worker failed after returning parsed data: ${event.data.error}`)
        } else {
          reject(new Error(event.data.error))
        }
      } else {
        finishWorker()
        if (!resultDelivered) {
          reject(new Error('The workbook worker returned an unexpected response.'))
        }
      }
    }

    worker.onerror = (event) => {
      finishWorker()
      if (resultDelivered) {
        console.error(event.message || 'The workbook cache could not be saved in this browser.')
      } else {
        reject(new Error(event.message || 'The workbook could not be read in this browser.'))
      }
    }

    worker.postMessage(file)
  })
}
