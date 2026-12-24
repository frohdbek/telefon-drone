package tr.com.trendsai.drone;

import android.content.pm.PackageManager;
import com.google.androidbrowserhelper.trusted.LauncherActivity;
import com.google.androidbrowserhelper.trusted.TwaLauncher;

/**
 * Oyunu her zaman Chrome ile açar. Kütüphane kendi başına telefonun varsayılan tarayıcısını seçer;
 * bu tarayıcı Brave ise eğim sensörünü engellediği için drone sürülemiyordu.
 */
public class AnaEkran extends LauncherActivity {
    private static final String CHROME = "com.android.chrome";

    @Override
    protected TwaLauncher createTwaLauncher() {
        try {
            if (getPackageManager().getApplicationInfo(CHROME, 0).enabled) return new TwaLauncher(this, CHROME);
        } catch (PackageManager.NameNotFoundException e) {
            // Chrome yok: varsayılan tarayıcıyla devam et.
        }
        return super.createTwaLauncher();
    }
}
