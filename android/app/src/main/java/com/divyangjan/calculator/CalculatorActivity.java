package com.divyangjan.calculator;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.pdf.PdfRenderer;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelFileDescriptor;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.PopupMenu;
import android.widget.TextView;
import android.widget.Toast;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;

/**
 * The shared calculator logic.
 *
 * This class deliberately contains no advertising code whatsoever: the
 * `basic` edition builds an empty MainActivity subclass of it, so that APK
 * carries no ad SDK, no ad views and no ad configuration. The `ad` edition
 * provides its own MainActivity subclass that adds the banner slots on top of
 * everything here (see src/ad/java/.../MainActivity.java).
 */
public class CalculatorActivity extends Activity {
    WebView web;
    Handler h = new Handler(Looper.getMainLooper());
    PdfRenderer renderer;
    ParcelFileDescriptor pdfFd;
    int page;
    float touchX;
    String mode = "splash";

    @Override public void onCreate(Bundle s){super.onCreate(s); showSplash();}
    @Override protected void onDestroy(){closePdf(); super.onDestroy();}
    @Override public void onBackPressed(){ if(mode.equals("about")||mode.equals("pdf")) calculator(); else super.onBackPressed(); }

    void closePdf(){ try{if(renderer!=null) renderer.close();}catch(Exception ignored){} renderer=null; try{if(pdfFd!=null) pdfFd.close();}catch(Exception ignored){} pdfFd=null; }

    void showSplash(){
        mode="splash";
        LinearLayout x=new LinearLayout(this); x.setOrientation(LinearLayout.VERTICAL); x.setGravity(Gravity.CENTER); x.setBackgroundColor(Color.WHITE);
        ImageView iv=new ImageView(this); iv.setImageResource(R.drawable.logo); iv.setAdjustViewBounds(true);
        x.addView(iv,new LinearLayout.LayoutParams(720,LinearLayout.LayoutParams.WRAP_CONTENT));
        TextView t=new TextView(this); t.setText("Divyangjan Calculator\nDr Ajay tripathi\nDistrict Hospital Satna, Madhya Pradesh"); t.setTextColor(Color.rgb(27,79,156)); t.setTextSize(18); t.setGravity(Gravity.CENTER); x.addView(t);
        setContentView(x); h.postDelayed(this::calculator,1000);
    }

    void calculator(){
        mode="calculator"; closePdf();
        LinearLayout root=new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL);
        if(web!=null){try{web.destroy();}catch(Exception ignored){} web=null;}
        web=new WebView(this); web.getSettings().setJavaScriptEnabled(true); web.setWebViewClient(new WebViewClient());
        web.loadUrl("file:///android_asset/divyangjan-calculator.html");
        root.addView(web,new LinearLayout.LayoutParams(-1,0,1));
        Button menu=new Button(this); menu.setText("Menu  •  About  •  Know More"); menu.setOnClickListener(menuButton->menu(menuButton));
        root.addView(menu,new LinearLayout.LayoutParams(-1,-2)); setContentView(root);
    }

    void menu(View anchor){
        PopupMenu m=new PopupMenu(this,anchor);
        m.getMenu().add("About").setOnMenuItemClickListener(i->{about();return true;});
        m.getMenu().add("Know More").setOnMenuItemClickListener(i->{pdf();return true;});
        m.show();
    }

    void about(){
        mode="about"; closePdf();
        WebView w=new WebView(this);
        w.loadDataWithBaseURL(null,"<h2>About</h2><p><b>Author:</b> Dr Ajay tripathi</p><p><b>District Hospital Satna, Madhya Pradesh</b></p><p>vinyasvastha06@gmail.com</p>","text/html","UTF-8",null);
        setContentView(w);
    }

    void pdf(){
        mode="pdf";
        try{openPdf(); }catch(Exception e){Toast.makeText(this,"Unable to open gazette: "+e.getMessage(),Toast.LENGTH_LONG).show(); calculator();}
    }

    void openPdf() throws Exception{
        closePdf();
        pdfFd=openSeekablePdfFd("gazette.pdf");
        renderer=new PdfRenderer(pdfFd);
        LinearLayout x=new LinearLayout(this); x.setOrientation(LinearLayout.VERTICAL);
        TextView bar=new TextView(this); x.addView(bar);
        ImageView v=new ImageView(this); v.setScaleType(ImageView.ScaleType.FIT_CENTER);
        x.addView(v,new LinearLayout.LayoutParams(-1,0,1));
        Button back=new Button(this); back.setText("Back"); back.setOnClickListener(ignored->calculator()); x.addView(back);
        setContentView(x); page=0; showPage(v,bar);
    }

    ParcelFileDescriptor openSeekablePdfFd(String assetName) throws Exception{
        File out=new File(getCacheDir(),"gazette.pdf");
        InputStream in=getAssets().open(assetName);
        FileOutputStream fos=new FileOutputStream(out);
        byte[] buf=new byte[65536];
        int n;
        while((n=in.read(buf))>0) fos.write(buf,0,n);
        fos.close(); in.close();
        return ParcelFileDescriptor.open(out, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    void showPage(ImageView v,TextView bar){
        PdfRenderer.Page p=renderer.openPage(page);
        int width=Math.min(p.getWidth()*2,2048);
        int height=(int)(p.getHeight()*((float)width/p.getWidth()));
        Bitmap b=Bitmap.createBitmap(width,height,Bitmap.Config.ARGB_8888);
        b.eraseColor(Color.WHITE);
        p.render(b,null,null,PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
        p.close();
        v.setImageBitmap(b);
        bar.setText(" Gazette  •  Page "+(page+1)+" / "+renderer.getPageCount());
        v.setOnTouchListener((view,event)->{
            if(event.getAction()==MotionEvent.ACTION_DOWN) touchX=event.getX();
            else if(event.getAction()==MotionEvent.ACTION_UP){
                float dx=event.getX()-touchX;
                if(dx<-80&&page<renderer.getPageCount()-1){page++;showPage(v,bar);}
                else if(dx>80&&page>0){page--;showPage(v,bar);}
            }
            return true;
        });
    }
}

