// What a file that cannot be opened throws, and the helper that throws it.
import { ModelError } from '../../model/tree.js';

export class FileError extends ModelError {}

export function fail(msg: string): never {
  throw new FileError(msg);
}
