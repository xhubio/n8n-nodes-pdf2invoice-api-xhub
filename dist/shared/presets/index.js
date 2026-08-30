"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PRESET_NAMES = exports.PRESETS = void 0;
exports.getPreset = getPreset;
const generic_invoice_de_json_1 = __importDefault(require("./generic-invoice-de.json"));
const generic_credit_note_de_json_1 = __importDefault(require("./generic-credit-note-de.json"));
const generic_partial_invoice_de_json_1 = __importDefault(require("./generic-partial-invoice-de.json"));
const generic_correction_de_json_1 = __importDefault(require("./generic-correction-de.json"));
exports.PRESETS = {
    'generic-invoice-de': generic_invoice_de_json_1.default,
    'generic-credit-note-de': generic_credit_note_de_json_1.default,
    'generic-partial-invoice-de': generic_partial_invoice_de_json_1.default,
    'generic-correction-de': generic_correction_de_json_1.default,
};
exports.PRESET_NAMES = Object.keys(exports.PRESETS);
function getPreset(name) {
    const preset = exports.PRESETS[name];
    if (!preset)
        throw new Error(`Unknown preset "${name}". Known presets: ${exports.PRESET_NAMES.join(', ')}.`);
    return structuredClone(preset);
}
//# sourceMappingURL=index.js.map