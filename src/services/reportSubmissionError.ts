/** An intake failure with a message safe to show directly to the reporter. */
export class ReportSubmissionError extends Error {}

/** A private resource the caller does not own. The response must not reveal that it exists. */
export class ResourceNotFoundError extends Error {
  constructor() {
    super('Not found.');
    this.name = 'ResourceNotFoundError';
  }
}
