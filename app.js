App({
  globalData: {
    version: '1.2.1'
  },

  // 新版本在后台下载好后提示重启，避免继续用旧版本的计算口径。
  onLaunch() {
    if (typeof wx.getUpdateManager !== 'function') return
    const updateManager = wx.getUpdateManager()
    updateManager.onUpdateReady(() => {
      wx.showModal({
        title: '新版本已就绪',
        content: '新版本已下载好，重启小程序后生效，是否现在重启？',
        confirmText: '重启',
        success(res) {
          if (res.confirm) updateManager.applyUpdate()
        }
      })
    })
  }
})
