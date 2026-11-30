/** A short sine tone as a `data:` URL, so stories can play audio without any stored file. */
export function toneUrl(hz: number, seconds = 2, sampleRate = 8000): string {
	const samples = Math.round(seconds * sampleRate);
	const buffer = new ArrayBuffer(44 + samples * 2);
	const view = new DataView(buffer);
	const write = (offset: number, text: string) => {
		for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
	};
	write(0, 'RIFF');
	view.setUint32(4, 36 + samples * 2, true);
	write(8, 'WAVE');
	write(12, 'fmt ');
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, sampleRate, true);
	view.setUint32(28, sampleRate * 2, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	write(36, 'data');
	view.setUint32(40, samples * 2, true);
	for (let i = 0; i < samples; i++) {
		const value = Math.sin((2 * Math.PI * hz * i) / sampleRate) * 0.25;
		view.setInt16(44 + i * 2, Math.round(value * 32767), true);
	}
	let binary = '';
	for (const byte of new Uint8Array(buffer)) binary += String.fromCharCode(byte);
	return `data:audio/wav;base64,${btoa(binary)}`;
}
