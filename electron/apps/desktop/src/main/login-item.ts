// spec/bots#offline. System Settings can change this while Brigadir is open.
export function loginItem(
	app: Pick<Electron.App, 'getLoginItemSettings' | 'setLoginItemSettings'>,
	value: boolean | null,
	platform = process.platform
) {
	if (platform !== 'darwin' && platform !== 'win32') return null;
	if (value !== null) app.setLoginItemSettings({ openAtLogin: value });
	return app.getLoginItemSettings().openAtLogin;
}
