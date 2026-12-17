type LogLevel = 'INFO' | 'WARN' | 'ERROR';

function formatLogMessage(level: LogLevel, context: string, message: string): string {
  const timestamp = new Date().toISOString();
  return `[${timestamp}] [${level}] [${context}] ${message}`;
}

export const logger = {
  info(context: string, message: string): void {
    console.info(formatLogMessage('INFO', context, message));
  },

  warn(context: string, message: string): void {
    console.warn(formatLogMessage('WARN', context, message));
  },

  error(context: string, message: string, error?: unknown): void {
    const formatted = formatLogMessage('ERROR', context, message);
    if (error instanceof Error) {
      console.error(`${formatted} - ${error.message}`);
      return;
    }
    if (error !== undefined) {
      console.error(formatted, error);
      return;
    }
    console.error(formatted);
  },
};
