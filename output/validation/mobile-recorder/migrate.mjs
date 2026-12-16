import fs from 'node:fs';
import ts from 'typescript';
const path = 'src/pages/TestSessionPage.tsx';
let source = fs.readFileSync(path, 'utf8');
fs.writeFileSync('output/validation/mobile-recorder/TestSessionPage.before.txt', source);
source = source.replaceAll('\r\n', '\n');
const cut = (start, end) => {
  const a = source.indexOf(start), b = source.indexOf(end, a);
  if (a < 0 || b < 0) throw new Error(start);
  source = source.slice(0, a) + source.slice(b);
};
cut('function getRecordingInstructions(', 'function MicrophoneBars(');
cut('  const [manualRecordingGuideStep,', '  const [isRecoveryUploadOpen,');
cut('  const deviceRecordingExperience =', '  const selectedLink =');
source = source.replace('  const selectedLink =', `  const effectiveProductType = chosenProductType ?? accessLinks.find((link) => link.productType === "website")?.productType ?? defaultProductType ?? accessLinks[0]?.productType ?? null;
  const selectedLink =`);
cut('  const recordingExperience =', '  const testerInstructionSteps =');
cut('  const handleManualRecordingStart =', '  const handleNativeRecordingPreparation =');
cut('  const manualRecordingDevice =', '  const shouldShowManualRecoveryUpload =');
cut('  useEffect(() => {\n    if (!isRecordingTest) {\n      return;\n    }\n\n    if (autoDetectedProductType', '  useEffect(() => {\n    if (!isNativeDesktopRecording || !liveRecordingStartedAt)');
for (const line of ['  Checkbox,\n', '  Stepper,\n', '  Mic,\n', '  resolveRecordingExperience,\n', '  type MobileOperatingSystem,\n', '  type RecordingExperience,\n']) source = source.replace(line, '');
source = source.replace('getOrderedAccessLinks, type AccessLinkItem', 'getOrderedAccessLinks');
source = source.replace('const [chosenProductType, setChosenProductType]', 'const [chosenProductType]');
source = source.replaceAll('resetNativeDesktopFlow', 'resetBrowserRecordingFlow');
source = source.replaceAll('!selectedLink || selectedLink.productType !== "website"', '!selectedLink');
source = source.replaceAll("Choose the website you're about to test", "Choose the app link you're about to test");
source = source.replaceAll('Try again in desktop Chrome or Edge.', 'Check recording permissions and try again.');
const values = new Map([['isNativeDesktopRecording', true], ['shouldShowManualRecordingCallout', false]]);
for (let pass = 0; pass < 15; pass++) {
  const file = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const edits = [];
  const value = (node) => {
    if (ts.isIdentifier(node)) return values.get(node.text);
    if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
    if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
    if (ts.isParenthesizedExpression(node)) return value(node.expression);
    if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken) {
      const v = value(node.operand); return v === undefined ? undefined : !v;
    }
    return undefined;
  };
  const visit = (node) => {
    let replacement;
    if (ts.isConditionalExpression(node) && value(node.condition) !== undefined) {
      replacement = (value(node.condition) ? node.whenTrue : node.whenFalse).getText(file);
    } else if (ts.isIfStatement(node) && value(node.expression) !== undefined) {
      replacement = (value(node.expression) ? node.thenStatement : node.elseStatement)?.getText(file) ?? '';
    } else if (ts.isBinaryExpression(node)) {
      const left = value(node.left), right = value(node.right), op = node.operatorToken.kind;
      if (op === ts.SyntaxKind.AmpersandAmpersandToken) {
        if (left === true) replacement = node.right.getText(file);
        if (right === true) replacement = node.left.getText(file);
        if (left === false || right === false) replacement = 'false';
      }
      if (op === ts.SyntaxKind.BarBarToken) {
        if (left === false) replacement = node.right.getText(file);
        if (right === false) replacement = node.left.getText(file);
      }
    }
    if (replacement !== undefined) { edits.push([node.getStart(file), node.end, replacement]); return; }
    ts.forEachChild(node, visit);
  };
  visit(file);
  if (!edits.length) break;
  for (const [a,b,replacement] of edits.reverse()) source = source.slice(0,a)+replacement+source.slice(b);
}
source = source.replaceAll('    isNativeDesktopRecording,\n', '').replaceAll('isNativeDesktopRecording, ', '');
fs.writeFileSync(path, source);
const lib = 'src/lib/recordings.ts';
let library = fs.readFileSync(lib, 'utf8');
library = library.slice(0, library.indexOf('export type RecordingExperienceMode')) + library.slice(library.indexOf('export interface RecordingTestSessionState'));
library = library.slice(0, library.indexOf('interface NavigatorWithUserAgentData')) + library.slice(library.indexOf('const multipartUploadCache'));
library = library.slice(0, library.indexOf('function isProbablyMobileNavigator')) + library.slice(library.indexOf('function fileHasAcceptedExtension'));
fs.writeFileSync(lib, library);
