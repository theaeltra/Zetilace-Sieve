/**
 * `@zetilace/sieve-ui` — shared command contracts plus the local-only HTTP
 * server and dashboard runtime for Zetilace Sieve.
 */

export {
  canonicalizeRepositoryRoot,
  openUrlBestEffort,
  PathSandboxError,
  RunCancelledError,
  RunInputError,
  RunStore,
  startUiServer,
  UiInputError,
} from "./server/index.js";
export type { StartUiServerOptions, UiSession } from "./server/server.js";
export type {
  ApiErrorBody,
  CapabilitiesResponse,
  CyclesPayload,
  ExportFormatInfo,
  ImpactSummary,
  IntelStatusPayload,
  IntelSyncPayload,
  RepositoryInfo,
  RepositorySummary,
  RunError,
  RunEvent,
  RunLogEntry,
  RunLogLevel,
  RunResultData,
  RunResultResponse,
  RunSnapshot,
  RunStage,
  RunStageStatus,
  RunStatus,
  RunSummary,
  ToolInfo,
  TracePayload,
  UnusedPayload,
} from "./shared/api-types.js";
export { buildCliCommand } from "./shared/command-builder.js";
export type { TranslationParams, UiTextKey } from "./shared/i18n.js";
export {
  localizeText,
  resolveUiLocale,
  translateUiText,
  UI_DICT,
  UI_LOCALES,
} from "./shared/i18n.js";
export type {
  CommandParams,
  CommandParamsMap,
  CommandRegistryEntry,
  CyclesParams,
  ImpactParams,
  IntelStatusParams,
  IntelSyncParams,
  ReachParams,
  ReportParams,
  RunCommandParams,
  RunCommandParamsMap,
  ScanParams,
  TraceParams,
  UnusedParams,
} from "./shared/registry.js";
export {
  CLI_BINARIES,
  COMMAND_CATEGORIES,
  COMMAND_REGISTRY,
  getCommandCategory,
  getCommandDefinition,
  isCommandId,
  orderedCommandOptions,
} from "./shared/registry.js";
export type {
  BooleanFlagOption,
  BuildCliCommandOptions,
  CliAliases,
  CliBinary,
  CliValueAlias,
  CommandCategory,
  CommandCategoryId,
  CommandDefinition,
  CommandId,
  CommandOption,
  CommandValidationIssue,
  EnumFlagOption,
  FlagOption,
  IntegerFlagOption,
  LocalizedText,
  OptionSurface,
  OptionValue,
  PositionalOption,
  StringFlagOption,
  UiLocale,
} from "./shared/types.js";
export type { ParamParseResult } from "./shared/validation.js";
export {
  CommandParamValidationError,
  parseCommandParams,
  parseRunParams,
  validateCommandParams,
  validateRunParams,
} from "./shared/validation.js";
