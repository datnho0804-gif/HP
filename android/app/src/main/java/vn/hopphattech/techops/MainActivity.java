package vn.hopphattech.techops;

import android.content.res.Configuration;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.view.Window;
import android.view.WindowManager;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppUpdaterPlugin.class);
        registerPlugin(HopphatImapPlugin.class);
        super.onCreate(savedInstanceState);
        enableEdgeToEdgeDisplay();
    }

    private void enableEdgeToEdgeDisplay() {
        Window window = getWindow();
        if (window == null) return;

        // Tràn viền Edge-to-Edge: nội dung web vẽ tràn lên dưới Status Bar & Navigation Bar
        WindowCompat.setDecorFitsSystemWindows(window, false);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setNavigationBarColor(Color.TRANSPARENT);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(lp);
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setStatusBarContrastEnforced(false);
            window.setNavigationBarContrastEnforced(false);
        }

        // Mặc định app ở nền sáng ⇒ icon giờ/pin màu tối; nếu Dark Mode thì icon sáng
        int nightModeFlags = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        boolean isSystemDark = nightModeFlags == Configuration.UI_MODE_NIGHT_YES;
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
        if (controller != null) {
            // App khóa giao diện sáng theo Single-User (StatusBar plugin sẽ cập nhật lại nếu đổi Dark Mode)
            controller.setAppearanceLightStatusBars(!isSystemDark || true);
            controller.setAppearanceLightNavigationBars(!isSystemDark || true);
        }
    }
}
