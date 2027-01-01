//! Ajustes comunes de los procesos auxiliares: el motor y la IA.

use std::process::Stdio;

use tokio::process::Command;

/// Proceso con prioridad baja, sin ventana de consola y que muere con su
/// dueño. La prioridad solo se ajusta en Windows, que es donde corre la app.
pub fn background(program: &std::path::Path) -> Command {
    let mut command = Command::new(program);
    command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    #[cfg(windows)]
    {
        const BELOW_NORMAL_PRIORITY_CLASS: u32 = 0x0000_4000;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(BELOW_NORMAL_PRIORITY_CLASS | CREATE_NO_WINDOW);
    }
    command
}
