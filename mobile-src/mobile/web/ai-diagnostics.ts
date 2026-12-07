type Failure = { name: string; message: string; issues?: unknown; native?: unknown }
type Attempt = {
  stage: string
  startedAt: string
  finishedAt?: string
  prompt: string
  rawResponse: string | null
  responseReceived: boolean
  model?: string
  status: 'running' | 'succeeded' | 'failed'
  error?: Failure
  automaticRecovery: boolean
}
type Recovery = { kind: string; reason: string; afterAttempt: number; outcome: 'started' | 'succeeded' | 'failed' }
export type AiDiagnostic = {
  id: string
  createdAt: string
  feature: string
  title?: string
  sourceUrl?: string
  studyId?: string
  model?: string
  protocol?: string
  automaticRecoveryTriggered: boolean
  recoveries: Recovery[]
  attempts: Attempt[]
}
export function diagnosticError(error: unknown): Failure {
  if (!(error instanceof Error)) return { name: 'Error', message: String(error) }
  const extra = error as Error & { issues?: unknown; diagnostic?: unknown }
  return { name: error.name, message: error.message, issues: extra.issues, native: extra.diagnostic }
}

// A trace belongs to one feature run. Parallel preferred-view generation gets its own trace.
// Successful runs stay in memory; once a failure occurs, keep its request history on disk.
export class AiTrace {
  readonly record: AiDiagnostic
  private failed = false
  constructor(
    metadata: Pick<AiDiagnostic, 'feature' | 'title' | 'sourceUrl' | 'studyId' | 'model' | 'protocol'>,
    private write: (record: AiDiagnostic) => Promise<unknown>,
    private storageError: (message: string) => void,
  ) {
    this.record = {
      ...metadata,
      id: `${Date.now()}-${Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) =>
        b.toString(16).padStart(2, '0'),
      ).join('')}`,
      createdAt: new Date().toISOString(),
      automaticRecoveryTriggered: false,
      recoveries: [],
      attempts: [],
    }
  }
  private async persist() {
    if (!this.failed) return
    try {
      await this.write(
        JSON.parse(
          JSON.stringify({
            ...this.record,
            attempts: this.record.attempts,
          }),
        ),
      )
    } catch (error) {
      this.storageError(`AI失败记录保存失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }
  async retry(kind: string, reason: string) {
    this.record.automaticRecoveryTriggered = true
    this.record.recoveries.push({ kind, reason, afterAttempt: this.record.attempts.length, outcome: 'started' })
    await this.persist()
  }
  async recovered() {
    const recovery = this.record.recoveries[this.record.recoveries.length - 1]
    if (recovery?.outcome === 'started') recovery.outcome = 'succeeded'
    await this.persist()
  }
  async validationFailure(error: unknown) {
    const attempt = this.record.attempts[this.record.attempts.length - 1]
    if (attempt) {
      attempt.status = 'failed'
      attempt.error = diagnosticError(error)
    }
    this.failed = true
    const recovery = this.record.recoveries[this.record.recoveries.length - 1]
    if (recovery && (recovery.outcome === 'started' || attempt?.automaticRecovery)) recovery.outcome = 'failed'
    await this.persist()
  }
  async run<R, T = R>(
    stage: string,
    prompt: string,
    request: () => Promise<R>,
    validate?: (response: R) => T,
  ): Promise<T> {
    const attempt: Attempt = {
      stage,
      prompt,
      startedAt: new Date().toISOString(),
      status: 'running',
      rawResponse: null,
      responseReceived: false,
      automaticRecovery: this.record.recoveries[this.record.recoveries.length - 1]?.outcome === 'started',
    }
    this.record.attempts.push(attempt)
    try {
      const response = await request()
      attempt.responseReceived = true
      const modelResponse = response as { text?: unknown; model?: string }
      attempt.rawResponse = typeof modelResponse?.text === 'string' ? modelResponse.text : JSON.stringify(response)
      attempt.model = modelResponse?.model || this.record.model
      const result = validate ? validate(response) : (response as unknown as T)
      attempt.status = 'succeeded'
      return result
    } catch (error) {
      attempt.error = diagnosticError(error)
      const native = attempt.error.native as { rawResponse?: unknown; httpStatus?: number } | undefined
      if (typeof native?.rawResponse === 'string') {
        attempt.rawResponse = native.rawResponse
        attempt.responseReceived = Boolean(native.httpStatus) || Boolean(native.rawResponse)
      }
      attempt.status = 'failed'
      this.failed = true
      const recovery = this.record.recoveries[this.record.recoveries.length - 1]
      if (recovery?.outcome === 'started') recovery.outcome = 'failed'
      throw error
    } finally {
      attempt.finishedAt = new Date().toISOString()
      await this.persist()
    }
  }
}
